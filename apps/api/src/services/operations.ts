import type { Queryable } from '@fleet/database';
import { createProvider, type FleetDataProvider } from '@fleet/integrations';
import { addDays, todayIn, type BoardBlock, type CategoryOccupancy, type DataSource, type ISODate, type MaintenanceOrder, type OperationsSummary, type Reservation, type Sourced, type UtilizationDay, type Vehicle } from '@fleet/shared';

export interface Operations { provider: FleetDataProvider; today: ISODate }

/** Escolhe o provedor ativo da empresa. Sem provedor ativo, falha: nunca assume dados demo. */
export async function operationsFor(db: Queryable, organizationId: string): Promise<Operations> {
  const [row] = await db.query<{ provider: DataSource | null; timezone: string | null }>(
    `SELECT i.provider, o.timezone FROM organizations o
     LEFT JOIN integration_configurations i ON i.organization_id = o.id AND i.is_active WHERE o.id = $1`, [organizationId]);
  return { provider: createProvider(row?.provider ?? 'rental_platform', db, organizationId), today: todayIn(row?.timezone ?? null) };
}

export const sourced = <T>(ops: Operations, data: T): Sourced<T> => ({ source: ops.provider.source, data });

export function summarize(vehicles: Vehicle[], reservations: Reservation[], today: ISODate): OperationsSummary {
  const count = (status: Vehicle['status']) => vehicles.filter((v) => v.status === status).length;
  return {
    vehicles: vehicles.length, rented: count('rented'), available: count('available'), maintenance: count('maintenance'),
    pickupsToday: reservations.filter((r) => r.status !== 'cancelled' && r.startDate === today).length,
    returnsToday: reservations.filter((r) => r.status !== 'cancelled' && r.endDate === today).length,
  };
}

const covers = (day: ISODate) => (item: { startDate: ISODate; endDate: ISODate }) => item.startDate <= day && item.endDate >= day;

/** Carro que ainda não voltou continua ocupado até hoje, mesmo depois da data combinada. */
const occupied = (reservations: Reservation[], today: ISODate) => reservations.filter((r) => r.status !== 'cancelled').map((r) => (r.status === 'late' ? { ...r, endDate: today } : r));

/** Situação da frota em cada um dos últimos 14 dias. Manutenção tem prioridade sobre reserva. */
export function utilization(vehicles: Vehicle[], reservations: Reservation[], maintenance: MaintenanceOrder[], today: ISODate): UtilizationDay[] {
  return Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, i - 13);
    const shop = new Set(maintenance.filter((m) => m.status !== 'scheduled').map((m) => (m.status === 'in_progress' && m.endDate < today ? { ...m, endDate: today } : m)).filter(covers(date)).map((m) => m.vehicleId));
    const out = new Set(occupied(reservations, today).filter(covers(date)).map((r) => r.vehicleId).filter((id) => !shop.has(id)));
    return { date, rented: out.size, maintenance: shop.size, available: vehicles.length - out.size - shop.size };
  });
}

/** Dias alugados sobre dias possíveis, por categoria, nos últimos 14 dias. Da maior para a menor. */
export function occupancyByCategory(vehicles: Vehicle[], reservations: Reservation[], today: ISODate): CategoryOccupancy[] {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  return [...new Set(vehicles.map((v) => v.category))].map((category) => {
    const group = vehicles.filter((v) => v.category === category);
    const used = group.reduce((sum, v) => sum + days.filter((d) => occupied(reservations, today).some((r) => r.vehicleId === v.id && covers(d)(r))).length, 0);
    return { category, percent: Math.round((used / (group.length * days.length)) * 100) };
  }).sort((a, b) => b.percent - a.percent);
}

/** Quadro da frota: de 3 dias atrás até 10 dias à frente. */
export function boardBlocks(reservations: Reservation[], maintenance: MaintenanceOrder[], today: ISODate): BoardBlock[] {
  const from = addDays(today, -3);
  const to = addDays(today, 10);
  const live = reservations.filter((r) => r.status !== 'cancelled');
  return [
    ...live.map((r): BoardBlock => ({ id: r.id, vehicleId: r.vehicleId,
      kind: r.status !== 'completed' && live.some((o) => o.id !== r.id && o.status !== 'completed' && o.vehicleId === r.vehicleId && o.startDate <= r.endDate && r.startDate <= o.endDate) ? 'conflict' : r.status, startDate: r.startDate, endDate: r.endDate, label: r.id })),
    ...maintenance.map((m): BoardBlock => ({ id: m.id, vehicleId: m.vehicleId, kind: 'maintenance', startDate: m.startDate, endDate: m.endDate, label: m.service })),
  ].filter((b) => b.endDate >= from && b.startDate <= to);
}
