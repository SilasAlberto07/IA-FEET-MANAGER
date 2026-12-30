import type { Queryable } from '@fleet/database';
import type { FastifyRequest } from 'fastify';

interface AuditEvent {
  organizationId: string | null; actorId: string | null; action: string;
  entityType?: string; entityId?: string; metadata?: Record<string, unknown>;
}

/** Use a mesma transação da mudança: ou grava os dois, ou nenhum. Nunca ponha senha, token ou texto de conversa em metadata. */
export async function audit(db: Queryable, request: FastifyRequest, event: AuditEvent): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (organization_id, actor_type, actor_id, action, entity_type, entity_id, metadata, ip, request_id)
     VALUES ($1, 'user', $2, $3, $4, $5, $6, $7, $8)`,
    [event.organizationId, event.actorId, event.action, event.entityType ?? null, event.entityId ?? null,
      JSON.stringify(event.metadata ?? {}), request.ip, request.id]);
}
