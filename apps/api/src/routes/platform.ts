import type { Queryable } from '@fleet/database';
import { AGENT_PERMISSIONS, GENERAL_MANAGER, modesFor, type Agent, type AgentPermission, type AuditEntry, type Conversation, type Message, type Notification, type OwnerDevice, type Settings } from '@fleet/shared';
import { z } from 'zod';
import type { RouteContext } from '../app.ts';
import { AppError, notFound } from '../errors.ts';
import { isCurrentSession, principalOf } from '../security.ts';
import { audit } from '../services/audit.ts';

const idParams = z.object({ id: z.uuid() });
const AGENT_SELECT = `SELECT a.id, a.key, a.name, a.department, a.title, a.status, a.responsibilities, b.name AS "reportsTo", coalesce((SELECT jsonb_agg(jsonb_build_object('key', p.permission, 'mode', p.mode) ORDER BY array_position(a.planned_permissions, p.permission)) FROM agent_permissions p WHERE p.agent_id = a.id), '[]') AS permissions,
    jsonb_build_object('instructions', a.instructions_ready, 'permissions', a.permissions_ready, 'tools', a.tools_ready, 'functionality', a.functionality_ready, 'tests', a.tests_passed) AS readiness,
    (SELECT count(*)::int FROM task_assignments x JOIN tasks t ON t.id = x.task_id AND t.status IN ('open', 'in_progress') AND (NOT t.is_demo OR EXISTS (SELECT 1 FROM integration_configurations c WHERE c.organization_id = a.organization_id AND c.provider = 'demo' AND c.is_active)) WHERE x.agent_id = a.id) AS "openTasks"
  FROM agents a LEFT JOIN agents b ON b.id = a.reports_to_agent_id WHERE a.organization_id = $1`;
const MESSAGE_COLUMNS = 'id::text AS id, sender_type AS sender, body, created_at AS "createdAt"';

/** Enquanto não estiver implementado, só o Alex recebe mensagens. Os demais ainda não têm conversa. */
async function findConversationAgent(db: Queryable, organizationId: string, id: string): Promise<Agent> {
  const [agent] = await db.query<Agent>(`${AGENT_SELECT} AND a.id = $2`, [organizationId, id]);
  if (!agent) throw notFound();
  if (agent.key !== GENERAL_MANAGER && agent.status !== 'active') throw new AppError(409, 'agent_not_available', 'Este agente ainda não foi implementado.');
  return agent;
}

export function platformRoutes({ app, db, config, orchestrator }: RouteContext) {
  app.get('/api/health', { config: { access: 'public' } }, async () => {
    await db.query('SELECT 1');
    return { status: 'ok' };
  });

  // ---- Agentes e conversas (cada usuário só vê as próprias conversas)
  app.get('/api/agents', { config: { access: 'agents:read' } }, async (request) =>
    db.query<Agent>(`${AGENT_SELECT} ORDER BY a.position`, [principalOf(request).organizationId]));

  app.get('/api/agents/:id/conversation', { config: { access: 'agents:converse' } }, async (request): Promise<Conversation> => {
    const me = principalOf(request);
    const agent = await findConversationAgent(db, me.organizationId, idParams.parse(request.params).id);
    const messages = await db.query<Message>(
      `SELECT * FROM (SELECT ${MESSAGE_COLUMNS}, m.id AS n FROM conversation_messages m
         WHERE conversation_id = (SELECT id FROM conversations WHERE organization_id = $1 AND user_id = $2 AND agent_id = $3)
         ORDER BY m.id DESC LIMIT 200) recent ORDER BY n`, [me.organizationId, me.userId, agent.id]);
    return { agent, repliesEnabled: orchestrator.enabled, messages: messages.map(({ id, sender, body, createdAt }) => ({ id, sender, body, createdAt })) };
  });

  app.post('/api/agents/:id/conversation', { config: { access: 'agents:converse' } }, async (request, reply) => {
    const me = principalOf(request);
    const agent = await findConversationAgent(db, me.organizationId, idParams.parse(request.params).id);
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
       FROM notifications WHERE organization_id = $1 AND user_id = $2 AND (NOT is_demo OR $3) ORDER BY created_at DESC LIMIT 100`, [me.organizationId, me.userId, me.source === 'demo']);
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

  // ---- Configurações
  app.get('/api/settings', { config: { access: 'settings:read' } }, async (request): Promise<Settings> => {
    const org = [principalOf(request).organizationId];
    const [organization] = await db.query<Settings['organization']>('SELECT name, timezone, currency FROM organizations WHERE id = $1', org);
    const [active] = await db.query<{ provider: string }>('SELECT provider FROM integration_configurations WHERE organization_id = $1 AND is_active', org);
    return {
      organization: organization!, environment: config.env,
      integration: { provider: active?.provider ?? 'none', status: active?.provider === 'demo' ? 'demo' : 'not_configured' },
      owner: {
        name: (await db.query<{ name: string }>(`SELECT u.name FROM organization_members m JOIN roles r ON r.id = m.role_id AND r.key = 'company_owner' JOIN users u ON u.id = m.user_id WHERE m.organization_id = $1 LIMIT 1`, org))[0]?.name ?? null,
        devices: (await db.query<OwnerDevice & { hash: string }>(
          `SELECT id, device_name AS name, created_at AS "activatedAt", last_used_at AS "lastUsedAt", token_hash AS hash FROM sessions
           WHERE organization_id = $1 AND device_name IS NOT NULL AND expires_at > now() ORDER BY created_at`, org))
          .map(({ hash, ...device }) => ({ ...device, current: isCurrentSession(config, request, hash) })),
      },
    };
  });

  /** Liga ou desliga a demonstração. Desligar não apaga nada: ela volta de onde parou. */
  app.post('/api/settings/demo', { config: { access: 'settings:manage' } }, async (request, reply) => {
    const me = principalOf(request);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(request.body);
    await db.transaction(async (tx) => {
      await tx.query("UPDATE integration_configurations SET is_active = $2 WHERE organization_id = $1 AND provider = 'demo'", [me.organizationId, enabled]);
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: enabled ? 'demo.enabled' : 'demo.disabled', entityType: 'integration', entityId: 'demo' });
    });
    return reply.status(204).send();
  });

  /** O diretor define o que cada agente pode fazer. Vale quando o agente entrar em operação. */
  app.post('/api/agents/:id/permissions', { config: { access: 'settings:manage' } }, async (request, reply) => {
    const me = principalOf(request);
    const { id } = idParams.parse(request.params);
    const { key, mode } = z.object({ key: z.enum(Object.keys(AGENT_PERMISSIONS) as [AgentPermission, ...AgentPermission[]]), mode: z.enum(['off', 'ask', 'auto']) }).parse(request.body);
    if (!modesFor(key).includes(mode)) throw new AppError(409, 'mode_not_allowed', 'Esta ação sempre depende de aprovação.');
    await db.transaction(async (tx) => {
      const changed = await tx.query('UPDATE agent_permissions SET mode = $4 WHERE organization_id = $1 AND agent_id = $2 AND permission = $3 RETURNING permission', [me.organizationId, id, key, mode]);
      if (!changed.length) throw notFound();
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'agent.permission_changed', entityType: 'agent', entityId: id, metadata: { key, mode } });
    });
    return reply.status(204).send();
  });
}
