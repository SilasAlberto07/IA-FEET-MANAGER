import { AGENT_ROSTER, defaultMode } from '@fleet/shared';
import type { Database, Queryable } from './client.ts';

/**
 * Deixa os agentes da empresa iguais ao catálogo: inclui os que faltam e atualiza o perfil dos que existem.
 * Nunca mexe em status, nos itens de prontidão nem nas permissões já escolhidas. Pode rodar quantas vezes quiser.
 */
export async function syncAgents(tx: Queryable, organizationId: string): Promise<number> {
  const before = await tx.query<{ key: string }>('SELECT key FROM agents WHERE organization_id = $1', [organizationId]);
  for (const [position, a] of AGENT_ROSTER.entries()) {
    await tx.query(
      `INSERT INTO agents (organization_id, key, position, name, department, title, responsibilities, planned_permissions)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (organization_id, key) DO UPDATE SET position = excluded.position, name = excluded.name, department = excluded.department,
         title = excluded.title, responsibilities = excluded.responsibilities, planned_permissions = excluded.planned_permissions`,
      [organizationId, a.key, position, a.name, a.department, a.title, JSON.stringify(a.responsibilities), a.plannedPermissions]);
  }
  for (const a of AGENT_ROSTER) {
    await tx.query(
      `UPDATE agents SET reports_to_agent_id = (SELECT id FROM agents WHERE organization_id = $1 AND key = $3) WHERE organization_id = $1 AND key = $2`,
      [organizationId, a.key, a.reportsTo]);
  }
  for (const a of AGENT_ROSTER) {
    // Só inclui o que falta e retira o que saiu do catálogo: a escolha do diretor nunca é alterada.
    await tx.query('DELETE FROM agent_permissions WHERE agent_id = (SELECT id FROM agents WHERE organization_id = $1 AND key = $2) AND NOT (permission = ANY($3))', [organizationId, a.key, a.plannedPermissions]);
    for (const p of a.plannedPermissions) {
      await tx.query('INSERT INTO agent_permissions (organization_id, agent_id, permission, mode) SELECT $1, id, $3, $4 FROM agents WHERE organization_id = $1 AND key = $2 ON CONFLICT DO NOTHING', [organizationId, a.key, p, defaultMode(p)]);
    }
  }
  const added = AGENT_ROSTER.filter((a) => !before.some((b) => b.key === a.key)).map((a) => a.name);
  if (added.length) {
    await tx.query(`INSERT INTO audit_logs (organization_id, actor_type, action, entity_type, entity_id, metadata) VALUES ($1, 'system', 'agents.registered', 'organization', $2, $3)`,
      [organizationId, organizationId, JSON.stringify({ names: added })]);
  }
  return added.length;
}

export async function syncAllAgents(db: Database): Promise<number> {
  return db.transaction(async (tx) => {
    let added = 0;
    for (const { id } of await tx.query<{ id: string }>('SELECT id FROM organizations')) added += await syncAgents(tx, id);
    return added;
  });
}
