import type { Approval, Customer, DailyReport, Dashboard, FinanceDay, MaintenanceOrder, Permission, Reservation, Sourced, Task, Vehicle } from '@fleet/shared';
import { z } from 'zod';
import type { RouteContext } from '../app.ts';
import { AppError, notFound } from '../errors.ts';
import { principalOf, type Principal } from '../security.ts';
import { audit } from '../services/audit.ts';
import { boardBlocks, occupancyByCategory, operationsFor, sourced, summarize, utilization } from '../services/operations.ts';

/** Nome de cliente é dado pessoal: sai da resposta de quem não pode ver clientes. */
const visibleTo = (me: Principal, list: Reservation[]) =>
  me.permissions.has('customers:read') ? list : list.map((r) => ({ ...r, customerName: null }));

export function operationsRoutes({ app, db }: RouteContext) {
  app.get('/api/fleet', { config: { access: 'fleet:read' } }, async (request): Promise<Sourced<Vehicle[]>> => {
    const ops = await operationsFor(db, principalOf(request).organizationId);
    return sourced(ops, await ops.provider.listVehicles(ops.today));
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

  app.get('/api/dashboard', { config: { access: 'dashboard:read' } }, async (request): Promise<Sourced<Dashboard>> => {
    const me = principalOf(request);
    const can = (...needed: Permission[]) => needed.every((p) => me.permissions.has(p));
    const ops = await operationsFor(db, me.organizationId);
    const seesFleet = can('fleet:read', 'reservations:read', 'maintenance:read');
    const [vehicles, reservations, maintenance] = seesFleet
      ? await Promise.all([ops.provider.listVehicles(ops.today), ops.provider.listReservations(ops.today), ops.provider.listMaintenance(ops.today)])
      : [[], [], []];
    return sourced(ops, {
      today: ops.today,
      summary: seesFleet ? summarize(vehicles, reservations, ops.today) : null,
      board: seesFleet ? { vehicles, blocks: boardBlocks(reservations, maintenance, ops.today) } : null,
      utilization: seesFleet ? utilization(vehicles, reservations, maintenance, ops.today) : null,
      occupancy: seesFleet ? occupancyByCategory(vehicles, reservations, ops.today) : null,
      // Onde um carro alugado está revela onde o cliente está: exige também ver clientes.
      telemetry: seesFleet && can('customers:read') ? await ops.provider.getTelemetry(ops.today) : null,
      finance: can('finance:read') ? await ops.provider.listFinance(ops.today) : null,
      approvals: can('approvals:read') ? await db.query<Approval>(
        `SELECT p.id, p.title, p.description, a.name AS "requestedBy", p.created_at AS "createdAt", p.is_demo AS "isDemo"
         FROM approvals p LEFT JOIN agents a ON a.id = p.requested_by_agent_id
         WHERE p.organization_id = $1 AND p.status = 'pending' ORDER BY p.created_at, p.id LIMIT 20`, [me.organizationId]) : null,
      tasks: can('tasks:read') ? await db.query<Task>(
        `SELECT t.id, t.title, t.status, t.priority, t.due_at AS "dueAt", t.is_demo AS "isDemo",
           (SELECT string_agg(coalesce(u.name, a.name), ', ') FROM task_assignments x
            LEFT JOIN users u ON u.id = x.user_id LEFT JOIN agents a ON a.id = x.agent_id WHERE x.task_id = t.id) AS assignee
         FROM tasks t WHERE t.organization_id = $1 AND t.status IN ('open', 'in_progress') ORDER BY t.due_at NULLS LAST LIMIT 20`, [me.organizationId]) : null,
    });
  });

  app.get('/api/reports/daily', { config: { access: 'reports:read' } }, async (request): Promise<Sourced<DailyReport>> => {
    const me = principalOf(request);
    const { provider, today } = await operationsFor(db, me.organizationId);
    const [vehicles, reservations, maintenance] = await Promise.all([provider.listVehicles(today), provider.listReservations(today), provider.listMaintenance(today)]);
    return { source: provider.source, data: {
      date: today, summary: summarize(vehicles, reservations, today),
      finance: me.permissions.has('finance:read') ? (await provider.listFinance(today)).at(-1) ?? null : null,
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
}
