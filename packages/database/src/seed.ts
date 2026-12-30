import { DEFAULT_ROLES, GENERAL_MANAGER, PERMISSIONS, type RoleKey } from '@fleet/shared';
import { syncAgents } from './agents.ts';
import type { Database, Queryable } from './client.ts';
import { hashPassword } from './password.ts';

interface Person { name: string; email: string; password: string }
interface Created { organizationId: string; ownerId: string; agentId: string; roleIds: Record<RoleKey, string> }

async function insertId(tx: Queryable, sql: string, params: unknown[]): Promise<string> {
  const [row] = await tx.query<{ id: string }>(sql, params);
  return row!.id;
}

export async function addMember(tx: Queryable, organizationId: string, roleId: string, person: Person): Promise<string> {
  const id = await insertId(tx, 'INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id',
    [person.email, person.name, await hashPassword(person.password)]);
  await tx.query('INSERT INTO organization_members (organization_id, user_id, role_id) VALUES ($1, $2, $3)', [organizationId, id, roleId]);
  return id;
}

/** Cria uma empresa com papéis, diretor, os agentes (planejados) e o provedor demo ativo. */
export async function createOrganization(tx: Queryable, name: string, owner: Person | null, timezone: string | null = null): Promise<Created> {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await tx.query('INSERT INTO permissions (key, description) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET description = excluded.description', [key, description]);
  }
  const organizationId = await insertId(tx, 'INSERT INTO organizations (name, timezone) VALUES ($1, $2) RETURNING id', [name, timezone]);
  const roleIds = {} as Record<RoleKey, string>;
  for (const [key, role] of Object.entries(DEFAULT_ROLES) as [RoleKey, (typeof DEFAULT_ROLES)[RoleKey]][]) {
    roleIds[key] = await insertId(tx, 'INSERT INTO roles (organization_id, key, name) VALUES ($1, $2, $3) RETURNING id', [organizationId, key, role.name]);
    for (const permission of role.permissions) {
      await tx.query('INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2)', [roleIds[key], permission]);
    }
  }
  const ownerId = owner ? await addMember(tx, organizationId, roleIds.director, owner) : '';
  await syncAgents(tx, organizationId);
  const [manager] = await tx.query<{ id: string }>('SELECT id FROM agents WHERE organization_id = $1 AND key = $2', [organizationId, GENERAL_MANAGER]);
  const agentId = manager!.id;
  await tx.query(`INSERT INTO integration_configurations (organization_id, provider, is_active) VALUES ($1, 'demo', true), ($1, 'rental_platform', false)`, [organizationId]);
  await tx.query(`INSERT INTO audit_logs (organization_id, actor_type, action, entity_type, entity_id) VALUES ($1, 'system', 'organization.created', 'organization', $2)`, [organizationId, organizationId]);
  return { organizationId, ownerId, agentId, roleIds };
}

export async function hasOrganization(db: Queryable): Promise<boolean> {
  return (await db.query('SELECT 1 FROM organizations LIMIT 1')).length > 0;
}

/** Empresa de demonstração. Sem diretor informado, a tela de primeiro acesso cria o login dele. A frota e os alertas nascem depois, na simulação e na vigilância. */
export async function seedDemo(db: Database, owner: Person | null = null, viewer: Person | null = null): Promise<Created> {
  return db.transaction(async (tx) => {
    const org = await createOrganization(tx, 'Fasttrack Rental Car', owner, 'America/New_York');
    if (viewer) await addMember(tx, org.organizationId, org.roleIds.viewer, viewer);

    for (const [title, description] of [
      ['Reembolso de US$ 45,00 (demo)', 'Exemplo de pedido que um agente enviaria antes de mexer com dinheiro. Decidir aqui não movimenta nada.'],
      ['Desconto de 10% para motorista antigo (demo)', 'Exemplo de pedido de exceção de preço. Decidir aqui não altera nenhuma locação.'],
    ]) {
      await tx.query('INSERT INTO approvals (organization_id, requested_by_agent_id, title, description, is_demo) VALUES ($1, $2, $3, $4, true)',
        [org.organizationId, org.agentId, title, description]);
    }
    return org;
  });
}
