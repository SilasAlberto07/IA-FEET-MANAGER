import type { Queryable } from '@fleet/database';
import type { Agent, AuditEntry, Conversation, Message, Notification, Settings } from '@fleet/shared';
import { z } from 'zod';
import type { RouteContext } from '../app.ts';
import { notFound } from '../errors.ts';
import { principalOf } from '../security.ts';
import { audit } from '../services/audit.ts';

const idParams = z.object({ id: z.uuid() });
const AGENT_COLUMNS = 'id, name, title, description, status';
const MESSAGE_COLUMNS = 'id::text AS id, sender_type AS sender, body, created_at AS "createdAt"';

async function findAgent(db: Queryable, organizationId: string, id: string): Promise<Agent> {
  const [agent] = await db.query<Agent>(`SELECT ${AGENT_COLUMNS} FROM agents WHERE organization_id = $1 AND id = $2`, [organizationId, id]);
  if (!agent) throw notFound();
  return agent;
}

export function platformRoutes({ app, db, config, orchestrator }: RouteContext) {
  app.get('/api/health', { config: { access: 'public' } }, async () => {
    await db.query('SELECT 1');
    return { status: 'ok' };
  });

  // ---- Agentes e conversas (cada usuário só vê as próprias conversas)
  app.get('/api/agents', { config: { access: 'agents:read' } }, async (request) =>
    db.query<Agent>(`SELECT ${AGENT_COLUMNS} FROM agents WHERE organization_id = $1 ORDER BY name`, [principalOf(request).organizationId]));

  app.get('/api/agents/:id/conversation', { config: { access: 'agents:converse' } }, async (request): Promise<Conversation> => {
    const me = principalOf(request);
    const agent = await findAgent(db, me.organizationId, idParams.parse(request.params).id);
    const messages = await db.query<Message>(
      `SELECT * FROM (SELECT ${MESSAGE_COLUMNS}, m.id AS n FROM conversation_messages m
         WHERE conversation_id = (SELECT id FROM conversations WHERE organization_id = $1 AND user_id = $2 AND agent_id = $3)
         ORDER BY m.id DESC LIMIT 200) recent ORDER BY n`, [me.organizationId, me.userId, agent.id]);
    return { agent, repliesEnabled: orchestrator.enabled, messages: messages.map(({ id, sender, body, createdAt }) => ({ id, sender, body, createdAt })) };
  });

  app.post('/api/agents/:id/conversation', { config: { access: 'agents:converse' } }, async (request, reply) => {
    const me = principalOf(request);
    const agent = await findAgent(db, me.organizationId, idParams.parse(request.params).id);
    const { body } = z.object({ body: z.string().trim().min(1).max(4000) }).parse(request.body);
    const { conversationId, message } = await db.transaction(async (tx) => {
      const [conversation] = await tx.query<{ id: string }>(
        `INSERT INTO conversations (organization_id, user_id, agent_id) VALUES ($1, $2, $3)
         ON CONFLICT (organization_id, user_id, agent_id) DO UPDATE SET agent_id = excluded.agent_id RETURNING id`, [me.organizationId, me.userId, agent.id]);
      const [saved] = await tx.query<Message>(
        `INSERT INTO conversation_messages (organization_id, conversation_id, sender_type, body) VALUES ($1, $2, 'user', $3) RETURNING ${MESSAGE_COLUMNS}`,
        [me.organizationId, conversation!.id, body]);
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'conversation.message_sent', entityType: 'agent', entityId: agent.id });
      return { conversationId: conversation!.id, message: saved! };
    });
    const answer = await orchestrator.reply(body, { organizationId: me.organizationId, agentId: agent.id, conversationId, requestId: request.id });
    if (answer.status === 'replied') {
      await db.query(`INSERT INTO conversation_messages (organization_id, conversation_id, sender_type, body) VALUES ($1, $2, 'agent', $3)`,
        [me.organizationId, conversationId, answer.body]);
    }
    return reply.status(201).send(message);
  });

  // ---- Notificações (somente as do próprio usuário)
  app.get('/api/notifications', { config: { access: 'notifications:read' } }, async (request) => {
    const me = principalOf(request);
    return db.query<Notification>(
      `SELECT id, severity, title, body, created_at AS "createdAt", read_at AS "readAt", is_demo AS "isDemo"
       FROM notifications WHERE organization_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 100`, [me.organizationId, me.userId]);
  });
  app.post('/api/notifications/read', { config: { access: 'notifications:read' } }, async (request, reply) => {
    const me = principalOf(request);
    const { id } = z.object({ id: z.uuid().optional() }).parse(request.body); // sem id = todas
    await db.query('UPDATE notifications SET read_at = now() WHERE organization_id = $1 AND user_id = $2 AND read_at IS NULL AND ($3::uuid IS NULL OR id = $3)',
      [me.organizationId, me.userId, id ?? null]);
    return reply.status(204).send();
  });

  // ---- Auditoria
  app.get('/api/audit-logs', { config: { access: 'audit:read' } }, async (request) =>
    db.query<AuditEntry>(
      `SELECT l.id::text AS id, l.actor_type AS "actorType", coalesce(u.name, a.name) AS "actorName", l.action,
         l.entity_type AS "entityType", l.entity_id AS "entityId", l.created_at AS "createdAt"
       FROM audit_logs l LEFT JOIN users u ON l.actor_type = 'user' AND u.id = l.actor_id LEFT JOIN agents a ON l.actor_type = 'agent' AND a.id = l.actor_id
       WHERE l.organization_id = $1 ORDER BY l.id DESC LIMIT 100`, [principalOf(request).organizationId]));

  // ---- Configurações (somente leitura nesta fase)
  app.get('/api/settings', { config: { access: 'settings:read' } }, async (request): Promise<Settings> => {
    const org = [principalOf(request).organizationId];
    const [organization] = await db.query<Settings['organization']>('SELECT name, timezone, currency FROM organizations WHERE id = $1', org);
    const [active] = await db.query<{ provider: string }>('SELECT provider FROM integration_configurations WHERE organization_id = $1 AND is_active', org);
    return {
      organization: organization!, environment: config.env,
      integration: { provider: active?.provider ?? 'none', status: active?.provider === 'demo' ? 'demo' : 'not_configured' },
      members: await db.query(
        `SELECT u.name, u.email, r.name AS role, u.is_active AS active FROM organization_members m
         JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id WHERE m.organization_id = $1 ORDER BY u.created_at, u.name`, org),
      roles: await db.query(
        `SELECT r.name, ARRAY(SELECT permission_key FROM role_permissions p WHERE p.role_id = r.id ORDER BY 1) AS permissions
         FROM roles r WHERE r.organization_id = $1 ORDER BY r.name`, org),
    };
  });
}
