import { advanceSimulation, simulateEvent, simulateFix, type Queryable } from '@fleet/database';
import { SIMULATION_EVENTS, type Approval, type Customer, type CustomerCase, type DailyReport, type Dashboard, type FinanceDay, type Investor, type MaintenanceOrder, type Payment, type Payout, type Permission, type Reservation, type Severity, type Sourced, type Task, type Vehicle } from '@fleet/shared';
import { z } from 'zod';
import type { RouteContext } from '../app.ts';
import { AppError, notFound } from '../errors.ts';
import { principalOf, type Principal } from '../security.ts';
import { audit } from '../services/audit.ts';
import { runMonitor, waitMonitorTurn } from '../services/monitor.ts';
import { boardBlocks, occupancyByCategory, operationsFor, sourced, summarize, utilization } from '../services/operations.ts';

/** Nome de cliente é dado pessoal: sai da resposta de quem não pode ver clientes. */
const visibleTo = (me: Principal, list: Reservation[]) =>
  me.permissions.has('customers:read') ? list : list.map((r) => ({ ...r, customerName: null }));

/** De quem é cada carro só aparece para quem pode ver investidores. */
const fleetFor = (me: Principal, list: Vehicle[]) => (me.permissions.has('investors:read') ? list : list.map((v) => ({ ...v, investorName: null })));

const FIXABLE = ['late_return', 'reservation_conflict', 'payment_overdue', 'complaint_waiting', 'inconsistency', 'maintenance_due', 'payout_overdue'];

/** Tarefas abertas, das mais graves para as mais leves, com o alerta que deu origem a cada uma. */
async function listTasks(db: Queryable, organizationId: string, demo: boolean): Promise<Task[]> {
  const rows = await db.query<Task>(
    `SELECT t.id, t.title, t.status, t.priority, t.due_at AS "dueAt", t.is_demo AS "isDemo", t.created_at AS "createdAt",
       (SELECT string_agg(coalesce(u.name, a.name), ', ') FROM task_assignments x
        LEFT JOIN users u ON u.id = x.user_id LEFT JOIN agents a ON a.id = x.agent_id WHERE x.task_id = t.id) AS assignee,
       CASE WHEN f.id IS NULL THEN NULL ELSE jsonb_build_object('id', f.id, 'rule', f.rule, 'severity', f.severity, 'detail', f.detail, 'canSimulateFix', f.source = 'demo' AND f.rule = ANY($2)) END AS finding
     FROM tasks t LEFT JOIN findings f ON f.task_id = t.id
     WHERE t.organization_id = $1 AND t.status IN ('open', 'in_progress') AND (NOT t.is_demo OR $3)
     ORDER BY CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.created_at, t.title LIMIT 50`, [organizationId, FIXABLE, demo]);
  return rows;
}

export function operationsRoutes({ app, db }: RouteContext) {
  app.get('/api/fleet', { config: { access: 'fleet:read' } }, async (request): Promise<Sourced<Vehicle[]>> => {
    const me = principalOf(request);
    const ops = await operationsFor(db, me.organizationId);
    return sourced(ops, fleetFor(me, await ops.provider.listVehicles(ops.today)));
  });
  app.get('/api/reservations', { config: { access: 'reservations:read' } }, async (request): Promise<Sourced<Reservation[]>> => {
    const me = principalOf(request);
    const ops = await operationsFor(db, me.organizationId);
    return sourced(ops, visibleTo(me, await ops.provider.listReservations(ops.today)));
  });
  app.get('/api/customers', { config: { access: 'customers:read' } }, async (request): Promise<Sourced<Customer[]>> => {
    const ops = await operationsFor(db, principalOf(request).organizationId);
    return sourced(ops, await ops.provider.listCustomers(ops.today));
  });
  app.get('/api/maintenance', { config: { access: 'maintenance:read' } }, async (request): Promise<Sourced<MaintenanceOrder[]>> => {
    const ops = await operationsFor(db, principalOf(request).organizationId);
    return sourced(ops, await ops.provider.listMaintenance(ops.today));
  });
  app.get('/api/finance', { config: { access: 'finance:read' } }, async (request): Promise<Sourced<FinanceDay[]>> => {
    const ops = await operationsFor(db, principalOf(request).organizationId);
    return sourced(ops, await ops.provider.listFinance(ops.today));
  });

  app.get('/api/payments', { config: { access: 'finance:read' } }, async (request): Promise<Sourced<Payment[]>> => {
    const ops = await operationsFor(db, principalOf(request).organizationId);
    return sourced(ops, await ops.provider.listPayments(ops.today));
  });
  app.get('/api/investors', { config: { access: 'investors:read' } }, async (request): Promise<Sourced<{ investors: Investor[]; payouts: Payout[] }>> => {
    const ops = await operationsFor(db, principalOf(request).organizationId);
    return sourced(ops, { investors: await ops.provider.listInvestors(ops.today), payouts: await ops.provider.listPayouts(ops.today) });
  });
  app.get('/api/cases', { config: { access: 'customers:read' } }, async (request): Promise<Sourced<CustomerCase[]>> => {
    const ops = await operationsFor(db, principalOf(request).organizationId);
    return sourced(ops, await ops.provider.listCases(ops.today));
  });

  app.get('/api/dashboard', { config: { access: 'dashboard:read' } }, async (request): Promise<Sourced<Dashboard>> => {
    const me = principalOf(request);
    const can = (...needed: Permission[]) => needed.every((p) => me.permissions.has(p));
    const ops = await operationsFor(db, me.organizationId);
    const demo = ops.provider.source === 'demo';
    const connected = demo; // o sistema da empresa ainda não tem conexão implementada
    const seesFleet = connected && can('fleet:read', 'reservations:read', 'maintenance:read');
    const [vehicles, reservations, maintenance] = seesFleet
      ? [await ops.provider.listVehicles(ops.today), await ops.provider.listReservations(ops.today), await ops.provider.listMaintenance(ops.today)]
      : [[], [], []];
    const overdue = connected && can('finance:read') ? (await ops.provider.listPayments(ops.today)).filter((p) => p.status === 'overdue') : null;
    const payouts = connected && can('investors:read') ? (await ops.provider.listPayouts(ops.today)).filter((p) => p.status !== 'paid') : null;
    const cents = (list: { amountCents: number }[]) => list.reduce((sum, p) => sum + p.amountCents, 0);
    return sourced(ops, {
      today: ops.today, connected,
      summary: seesFleet ? summarize(vehicles, reservations, ops.today) : null,
      board: seesFleet ? { vehicles: fleetFor(me, vehicles), blocks: boardBlocks(reservations, maintenance, ops.today) } : null,
      utilization: seesFleet ? utilization(vehicles, reservations, maintenance, ops.today) : null,
      occupancy: seesFleet ? occupancyByCategory(vehicles, reservations, ops.today) : null,
      // Onde um carro alugado está revela onde o cliente está: exige também ver clientes.
      telemetry: seesFleet && can('customers:read') ? await ops.provider.getTelemetry(ops.today) : null,
      finance: connected && can('finance:read') ? await ops.provider.listFinance(ops.today) : null,
      overdue: overdue && { cents: cents(overdue), rentals: new Set(overdue.map((p) => p.reservationId)).size },
      payouts: payouts && { cents: cents(payouts), pending: payouts.length },
      approvals: can('approvals:read') ? await db.query<Approval>(
        `SELECT p.id, p.title, p.description, a.name AS "requestedBy", p.created_at AS "createdAt", p.is_demo AS "isDemo"
         FROM approvals p LEFT JOIN agents a ON a.id = p.requested_by_agent_id
         WHERE p.organization_id = $1 AND p.status = 'pending' AND (NOT p.is_demo OR $2) ORDER BY p.created_at, p.id LIMIT 20`, [me.organizationId, demo]) : null,
      tasks: can('tasks:read') ? await listTasks(db, me.organizationId, demo) : null,
      lastCheckAt: connected ? (await db.query<{ at: string }>('SELECT last_run_at AS at FROM monitor_state WHERE organization_id = $1', [me.organizationId]))[0]?.at ?? null : null,
    });
  });

  app.get('/api/reports/daily', { config: { access: 'reports:read' } }, async (request): Promise<Sourced<DailyReport>> => {
    const me = principalOf(request);
    const { provider, today } = await operationsFor(db, me.organizationId);
    const [vehicles, reservations, maintenance] = await Promise.all([provider.listVehicles(today), provider.listReservations(today), provider.listMaintenance(today)]);
    const open = await db.query<{ severity: Severity }>('SELECT severity FROM findings WHERE organization_id = $1 AND source = $2 AND resolved_at IS NULL', [me.organizationId, provider.source]);
    return { source: provider.source, data: {
      date: today, summary: summarize(vehicles, reservations, today),
      finance: me.permissions.has('finance:read') ? (await provider.listFinance(today)).at(-1) ?? null : null,
      alerts: Object.fromEntries((['critical', 'warning', 'info'] as Severity[]).map((level) => [level, open.filter((f) => f.severity === level).length])) as Record<Severity, number>,
      openMaintenance: maintenance.filter((m) => m.status !== 'completed').length,
    } };
  });

  /** Registra a decisão. Executar a ação aprovada pertence à fase dos agentes. */
  app.post('/api/approvals/:id/decision', { config: { access: 'approvals:decide' } }, async (request, reply) => {
    const me = principalOf(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    const { decision } = z.object({ decision: z.enum(['approved', 'rejected']) }).parse(request.body);
    await db.transaction(async (tx) => {
      // A condição "pending" garante que dois cliques simultâneos não decidam duas vezes.
      const changed = await tx.query(
        `UPDATE approvals SET status = $1, decided_by_user_id = $2, decided_at = now()
         WHERE id = $3 AND organization_id = $4 AND status = 'pending' RETURNING id`, [decision, me.userId, id, me.organizationId]);
      if (!changed.length) {
        const exists = await tx.query('SELECT 1 FROM approvals WHERE id = $1 AND organization_id = $2', [id, me.organizationId]);
        throw exists.length ? new AppError(409, 'already_decided', 'Este pedido já foi decidido.') : notFound();
      }
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: `approval.${decision}`, entityType: 'approval', entityId: id });
    });
    return reply.status(204).send();
  });

  // ---- Simulação: só existe enquanto a fonte de dados for demo. Nunca altera dados reais.
  const inSimulation = async (organizationId: string, work: (tx: Queryable, today: string) => Promise<boolean>, refusal: AppError) =>
    db.transaction(async (tx) => {
      await waitMonitorTurn(tx, organizationId);
      const { provider, today } = await operationsFor(tx, organizationId);
      if (provider.source !== 'demo') throw new AppError(409, 'not_simulated', 'A simulação só funciona com dados demo.');
      await advanceSimulation(tx, organizationId, today);
      if (!(await work(tx, today))) throw refusal;
      await runMonitor(tx, organizationId);
    });

  app.post('/api/simulation/events', { config: { access: 'simulation:run' } }, async (request, reply) => {
    const me = principalOf(request);
    const { event } = z.object({ event: z.enum(SIMULATION_EVENTS) }).parse(request.body);
    await inSimulation(me.organizationId, async (tx, today) => {
      const done = await simulateEvent(tx, me.organizationId, today, event);
      if (done) await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'simulation.event', entityType: 'simulation', entityId: event });
      return done;
    }, new AppError(409, 'nothing_to_simulate', 'Não há onde simular este problema agora.'));
    return reply.status(204).send();
  });

  app.post('/api/findings/:id/simulate-fix', { config: { access: 'simulation:run' } }, async (request, reply) => {
    const me = principalOf(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    await inSimulation(me.organizationId, async (tx, today) => {
      const [finding] = await tx.query<{ rule: string; entity: string | null }>(
        "SELECT rule, entity_code AS entity FROM findings WHERE id = $1 AND organization_id = $2 AND source = 'demo' AND resolved_at IS NULL", [id, me.organizationId]);
      if (!finding) throw notFound();
      const done = finding.entity !== null && await simulateFix(tx, me.organizationId, today, finding.rule, finding.entity);
      if (done) await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'simulation.fix', entityType: 'finding', entityId: id, metadata: finding });
      return done;
    }, new AppError(409, 'cannot_simulate_fix', 'Este alerta não tem solução simulada.'));
    return reply.status(204).send();
  });
}
