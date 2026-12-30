import { DEFAULT_ROLES, PERMISSIONS, type RoleKey } from '@fleet/shared';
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

/** Cria uma empresa com papéis, proprietário, o agente Alex e o provedor demo ativo. */
export async function createOrganization(tx: Queryable, name: string, owner: Person): Promise<Created> {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await tx.query('INSERT INTO permissions (key, description) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET description = excluded.description', [key, description]);
  }
  const organizationId = await insertId(tx, 'INSERT INTO organizations (name) VALUES ($1) RETURNING id', [name]);
  const roleIds = {} as Record<RoleKey, string>;
  for (const [key, role] of Object.entries(DEFAULT_ROLES) as [RoleKey, (typeof DEFAULT_ROLES)[RoleKey]][]) {
    roleIds[key] = await insertId(tx, 'INSERT INTO roles (organization_id, key, name) VALUES ($1, $2, $3) RETURNING id', [organizationId, key, role.name]);
    for (const permission of role.permissions) {
      await tx.query('INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2)', [roleIds[key], permission]);
    }
  }
  const ownerId = await addMember(tx, organizationId, roleIds.owner, owner);
  const agentId = await insertId(tx,
    `INSERT INTO agents (organization_id, key, name, title, description) VALUES ($1, 'general_manager', 'Alex', 'AI General Manager', $2) RETURNING id`,
    [organizationId, 'Gerente geral de IA. Fala português com Silas e inglês com clientes.']);
  await tx.query(`INSERT INTO integration_configurations (organization_id, provider, is_active) VALUES ($1, 'demo', true), ($1, 'rental_platform', false)`, [organizationId]);
  await tx.query(`INSERT INTO audit_logs (organization_id, actor_type, action, entity_type, entity_id) VALUES ($1, 'system', 'organization.created', 'organization', $2)`, [organizationId, organizationId]);
  return { organizationId, ownerId, agentId, roleIds };
}

export async function hasOrganization(db: Queryable): Promise<boolean> {
  return (await db.query('SELECT 1 FROM organizations LIMIT 1')).length > 0;
}

/** Empresa de demonstração. Todos os registros operacionais levam is_demo = true. */
export async function seedDemo(db: Database, owner: Person, viewer: Person): Promise<Created> {
  return db.transaction(async (tx) => {
    const org = await createOrganization(tx, 'Locadora Demo', owner);
    await addMember(tx, org.organizationId, org.roleIds.viewer, viewer);

    const notifications = [
      ['critical', 'Devolução em atraso (demo)', 'Exemplo de alerta crítico: um veículo não foi devolvido no prazo.', '20 minutes'],
      ['warning', 'Manutenção próxima (demo)', 'Exemplo de aviso: um veículo tem revisão marcada para os próximos dias.', '3 hours'],
      ['info', 'Relatório diário disponível (demo)', 'Exemplo de informação: o resumo do dia pode ser visto em Relatórios.', '1 day'],
    ];
    for (const [severity, title, body, age] of notifications) {
      await tx.query(`INSERT INTO notifications (organization_id, user_id, severity, title, body, is_demo, created_at)
        VALUES ($1, $2, $3, $4, $5, true, now() - $6::interval)`, [org.organizationId, org.ownerId, severity, title, body, age]);
    }
    const tasks: [string, string, string, number, boolean][] = [
      ['Confirmar data de saída da oficina (demo)', 'in_progress', 'high', 1, false],
      ['Revisar tarifas do fim de semana (demo)', 'open', 'normal', 2, false],
      ['Preparar resumo semanal da frota (demo)', 'open', 'low', 4, true],
    ];
    for (const [title, status, priority, days, toAgent] of tasks) {
      const taskId = await insertId(tx, `INSERT INTO tasks (organization_id, title, status, priority, due_at, created_by_user_id, is_demo)
        VALUES ($1, $2, $3, $4, now() + make_interval(days => $5::int), $6, true) RETURNING id`, [org.organizationId, title, status, priority, days, org.ownerId]);
      await tx.query('INSERT INTO task_assignments (organization_id, task_id, user_id, agent_id) VALUES ($1, $2, $3, $4)',
        [org.organizationId, taskId, toAgent ? null : org.ownerId, toAgent ? org.agentId : null]);
    }
    for (const [title, description] of [
      ['Reembolso de US$ 45,00 (demo)', 'Exemplo de pedido que um agente enviaria antes de mexer com dinheiro. Decidir aqui não movimenta nada.'],
      ['Desconto de 10% em locação longa (demo)', 'Exemplo de pedido de exceção de preço. Decidir aqui não altera nenhuma reserva.'],
    ]) {
      await tx.query('INSERT INTO approvals (organization_id, requested_by_agent_id, title, description, is_demo) VALUES ($1, $2, $3, $4, true)',
        [org.organizationId, org.agentId, title, description]);
    }
    return org;
  });
}
