import { advanceSimulation, type Database, type Queryable } from '@fleet/database';
import type { DataSource, Severity } from '@fleet/shared';
import { detect } from './detection.ts';
import { notify } from './notifications.ts';
import { operationsFor } from './operations.ts';

const EVERY_MS = 60_000;
const RANK: Record<Severity, number> = { info: 0, warning: 1, critical: 2 };
const PRIORITY: Record<Severity, string> = { info: 'low', warning: 'normal', critical: 'high' };

const log = (tx: Queryable, org: string, action: string, id: string, metadata: object) =>
  tx.query(`INSERT INTO audit_logs (organization_id, actor_type, action, entity_type, entity_id, metadata) VALUES ($1, 'system', $2, 'finding', $3, $4)`, [org, action, id, JSON.stringify(metadata)]);

/**
 * Compara o que as regras encontram agora com o que já estava aberto:
 * problema novo vira tarefa do agente responsável e aviso; problema que sumiu encerra a tarefa sozinho.
 */
export async function runMonitor(tx: Queryable, org: string): Promise<{ opened: number; resolved: number }> {
  const { provider, today } = await operationsFor(tx, org);
  const now = detect({
    vehicles: await provider.listVehicles(today), reservations: await provider.listReservations(today), maintenance: await provider.listMaintenance(today),
    payments: await provider.listPayments(today), payouts: await provider.listPayouts(today), cases: await provider.listCases(today), finance: await provider.listFinance(today),
  }, today);
  const open = await tx.query<{ id: string; key: string; severity: Severity; taskId: string }>(
    'SELECT id, dedupe_key AS key, severity, task_id AS "taskId" FROM findings WHERE organization_id = $1 AND source = $2 AND resolved_at IS NULL', [org, provider.source]);
  const agents = await tx.query<{ id: string; key: string; name: string }>('SELECT id, key, name FROM agents WHERE organization_id = $1', [org]);
  const readers = await tx.query<{ id: string }>(
    `SELECT m.user_id AS id FROM organization_members m JOIN users u ON u.id = m.user_id AND u.is_active
     JOIN role_permissions p ON p.role_id = m.role_id AND p.permission_key = 'tasks:read' WHERE m.organization_id = $1`, [org]);
  const demo = provider.source === 'demo';
  const tell = async (severity: Severity, title: string, detail: string, agent: string) => {
    if (severity === 'info') return; // informação fica só na lista, sem interromper ninguém
    for (const reader of readers) await notify(tx, { organizationId: org, userId: reader.id, severity, title, body: `${detail} Responsável: ${agent}.`, isDemo: demo });
  };

  let opened = 0;
  for (const f of now) {
    const agent = agents.find((a) => a.key === f.agent)!;
    const known = open.find((o) => o.key === f.key);
    if (known) {
      await tx.query('UPDATE findings SET severity = $2, title = $3, detail = $4 WHERE id = $1', [known.id, f.severity, f.title, f.detail]);
      await tx.query('UPDATE tasks SET title = $2, priority = $3 WHERE id = $1', [known.taskId, f.title, PRIORITY[f.severity]]);
      if (RANK[f.severity] > RANK[known.severity]) await tell(f.severity, f.title, f.detail, agent.name); // piorou: avisa de novo
      continue;
    }
    const [task] = await tx.query<{ id: string }>('INSERT INTO tasks (organization_id, title, description, priority, is_demo) VALUES ($1, $2, $3, $4, $5) RETURNING id', [org, f.title, f.detail, PRIORITY[f.severity], demo]);
    await tx.query('INSERT INTO task_assignments (organization_id, task_id, agent_id) VALUES ($1, $2, $3)', [org, task!.id, agent.id]);
    const [finding] = await tx.query<{ id: string }>(
      `INSERT INTO findings (organization_id, source, rule, dedupe_key, entity_code, agent_id, task_id, severity, title, detail) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [org, provider.source, f.rule, f.key, f.entity, agent.id, task!.id, f.severity, f.title, f.detail]);
    await log(tx, org, 'monitor.opened', finding!.id, { rule: f.rule, entity: f.entity, agent: agent.key });
    await tell(f.severity, f.title, f.detail, agent.name);
    opened++;
  }
  const gone = open.filter((o) => !now.some((f) => f.key === o.key));
  for (const o of gone) {
    await tx.query('UPDATE findings SET resolved_at = now() WHERE id = $1', [o.id]);
    await tx.query("UPDATE tasks SET status = 'done' WHERE id = $1", [o.taskId]);
    await log(tx, org, 'monitor.resolved', o.id, { key: o.key });
  }
  await tx.query('INSERT INTO monitor_state (organization_id, last_run_at) VALUES ($1, now()) ON CONFLICT (organization_id) DO UPDATE SET last_run_at = excluded.last_run_at', [org]);
  return { opened, resolved: gone.length };
}

/** Espera a vez, para um clique do usuário não se misturar com a volta automática. */
export const waitMonitorTurn = (tx: Queryable, org: string) => tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`monitor:${org}`]);

/** Uma volta completa em todas as empresas. A trava evita dois servidores fazendo o mesmo trabalho. */
export async function monitorAll(db: Database, onError: (error: unknown, org: string) => void): Promise<void> {
  const orgs = await db.query<{ id: string; provider: DataSource }>('SELECT organization_id AS id, provider FROM integration_configurations WHERE is_active');
  for (const { id, provider } of orgs) {
    try {
      await db.transaction(async (tx) => {
        const [lock] = await tx.query<{ ok: boolean }>('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS ok', [`monitor:${id}`]);
        if (!lock!.ok) return;
        if (provider === 'demo') await advanceSimulation(tx, id, (await operationsFor(tx, id)).today);
        await runMonitor(tx, id);
      });
    } catch (error) { onError(error, id); } // falha em uma empresa não para as outras
  }
}

/** Roda agora e a cada minuto. Devolve a função que desliga. */
export async function startMonitoring(db: Database, onError: (error: unknown, org: string) => void): Promise<() => Promise<void>> {
  let stopped = false;
  let current = monitorAll(db, onError);
  await current;
  let timer: NodeJS.Timeout;
  const plan = () => {
    timer = setTimeout(() => { current = monitorAll(db, onError).catch((e) => onError(e, '-')).finally(() => { if (!stopped) plan(); }); }, EVERY_MS);
  };
  plan();
  return async () => { stopped = true; clearTimeout(timer); await current; };
}
