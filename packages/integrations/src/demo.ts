import type { Queryable } from '@fleet/database';
import { type Customer, type CustomerCase, type FinanceDay, type Investor, type ISODate, type MaintenanceOrder, type MapPoint, type Payment, type Payout, type Reservation, type Telemetry, type TrackedVehicle, type Vehicle } from '@fleet/shared';
import type { FleetDataProvider } from './provider.ts';

// Trajetos inventados sobre um mapa que não representa nenhuma cidade: um para cada carro.
const ROUTES: [x: number, y: number][][] = [
  [[24, 68], [27, 60], [25, 54], [30, 46], [28, 40], [34, 34], [36, 24]], [[62, 58], [66, 54], [64, 46], [70, 42], [71, 34]],
  [[38, 46], [34, 54], [37, 60], [33, 68], [27, 76], [20, 78]], [[72, 16], [68, 20], [64, 18], [61, 26]],
  [[50, 80], [44, 78], [38, 74], [42, 64], [46, 54]], [[40, 34], [33, 42], [27, 46], [22, 54], [18, 62]],
  [[61, 38], [66, 34], [71, 28], [68, 22]], [[20, 28], [26, 24], [32, 28], [40, 20], [48, 26]],
  [[62, 42], [68, 48], [71, 54], [66, 60]], [[46, 40], [42, 48], [44, 58], [36, 66], [30, 60]],
  [[16, 44], [22, 38], [30, 36], [38, 40], [46, 34]], [[48, 66], [43, 72], [36, 70], [30, 76], [24, 72]],
];
/** Áreas do mapa onde ficam os carros parados, em fileiras de quatro. */
const LOT = { x: 76, y: 70 };
const SHOP = { x: 60, y: 70 };
const LAP_MINUTES = 50;

function along(route: [number, number][], progress: number): { position: MapPoint; path: MapPoint[] } {
  const lengths = route.slice(1).map(([x, y], i) => Math.hypot(x - route[i]![0], y - route[i]![1]));
  let left = lengths.reduce((a, b) => a + b, 0) * progress;
  const path: MapPoint[] = [{ x: route[0]![0], y: route[0]![1] }];
  for (const [i, length] of lengths.entries()) {
    const [a, b] = [route[i]!, route[i + 1]!];
    const part = Math.min(1, left / length);
    const point = { x: a[0] + (b[0] - a[0]) * part, y: a[1] + (b[1] - a[1]) * part };
    path.push(point);
    if (part < 1) break;
    left -= length;
  }
  return { position: path.at(-1)!, path };
}

/** Lê a locadora simulada, guardada no banco com source = 'demo'. Nunca enxerga dados reais. */
export class DemoDataProvider implements FleetDataProvider {
  readonly source = 'demo' as const;
  readonly #db: Queryable;
  readonly #org: string;
  constructor(db: Queryable, organizationId: string) { this.#db = db; this.#org = organizationId; }

  listVehicles(): Promise<Vehicle[]> {
    return this.#db.query<Vehicle>(
      `SELECT v.code AS id, v.plate, v.make, v.model, v.year, v.category, v.color, v.odometer_miles AS "odometerMiles", v.weekly_rate_cents AS "weeklyRateCents", i.name AS "investorName",
         v.next_service_miles AS "nextServiceMiles", v.next_service_date::text AS "nextServiceDate",
         CASE WHEN EXISTS (SELECT 1 FROM maintenance_orders m WHERE m.vehicle_id = v.id AND m.status = 'in_progress') THEN 'maintenance'
              WHEN EXISTS (SELECT 1 FROM reservations r WHERE r.vehicle_id = v.id AND r.status = 'picked_up') THEN 'rented' ELSE 'available' END AS status
       FROM vehicles v LEFT JOIN investors i ON i.id = v.investor_id WHERE v.organization_id = $1 AND v.source = 'demo' ORDER BY v.code`, [this.#org]);
  }

  listReservations(today: ISODate): Promise<Reservation[]> {
    return this.#db.query<Reservation>(
      `SELECT r.code AS id, v.code AS "vehicleId", v.model || ' ' || v.plate AS "vehicleLabel", c.code AS "customerId", c.name AS "customerName",
         r.start_date::text AS "startDate", r.end_date::text AS "endDate", r.total_cents AS "totalCents",
         CASE r.status WHEN 'returned' THEN 'completed' WHEN 'cancelled' THEN 'cancelled' WHEN 'booked' THEN 'upcoming' ELSE CASE WHEN r.end_date < $2::date THEN 'late' ELSE 'active' END END AS status
       FROM reservations r JOIN vehicles v ON v.id = r.vehicle_id JOIN customers c ON c.id = r.customer_id
       WHERE r.organization_id = $1 AND r.source = 'demo' ORDER BY r.start_date DESC, r.code DESC`, [this.#org, today]);
  }

  listCustomers(): Promise<Customer[]> {
    return this.#db.query<Customer>(
      `SELECT c.code AS id, c.name, c.email, c.phone, c.segment, (SELECT count(*)::int FROM reservations r WHERE r.customer_id = c.id AND r.status <> 'cancelled') AS reservations
       FROM customers c WHERE c.organization_id = $1 AND c.source = 'demo' ORDER BY c.code`, [this.#org]);
  }

  listMaintenance(): Promise<MaintenanceOrder[]> {
    return this.#db.query<MaintenanceOrder>(
      `SELECT m.code AS id, v.code AS "vehicleId", v.model || ' ' || v.plate AS "vehicleLabel", m.service, m.start_date::text AS "startDate", m.end_date::text AS "endDate", m.cost_cents AS "costCents", m.status
       FROM maintenance_orders m JOIN vehicles v ON v.id = m.vehicle_id WHERE m.organization_id = $1 AND m.source = 'demo' ORDER BY m.start_date DESC, m.code DESC`, [this.#org]);
  }

  listPayments(today: ISODate): Promise<Payment[]> {
    return this.#db.query<Payment>(
      `SELECT p.code AS id, r.code AS "reservationId", p.amount_cents AS "amountCents", p.due_date::text AS "dueDate", p.paid_on::text AS "paidOn",
         CASE WHEN p.paid_on IS NOT NULL THEN 'paid' WHEN p.due_date < $2::date THEN 'overdue' ELSE 'pending' END AS status
       FROM payments p JOIN reservations r ON r.id = p.reservation_id AND r.status <> 'cancelled'
       WHERE p.organization_id = $1 AND p.source = 'demo' ORDER BY p.due_date DESC, p.code DESC`, [this.#org, today]);
  }

  listInvestors(today: ISODate): Promise<Investor[]> {
    return this.#db.query<Investor>(
      `SELECT i.code AS id, i.name, i.email, i.joined_on::text AS "joinedOn", (SELECT count(*)::int FROM vehicles v WHERE v.investor_id = i.id) AS vehicles,
         (SELECT coalesce(sum(p.amount_cents), 0)::int FROM payments p JOIN reservations r ON r.id = p.reservation_id AND r.status <> 'cancelled' JOIN vehicles v ON v.id = r.vehicle_id
          WHERE v.investor_id = i.id AND p.paid_on BETWEEN date_trunc('month', $2::date)::date AND $2::date) AS "monthRevenueCents"
       FROM investors i WHERE i.organization_id = $1 AND i.source = 'demo' ORDER BY i.code`, [this.#org, today]);
  }

  listPayouts(today: ISODate): Promise<Payout[]> {
    return this.#db.query<Payout>(
      `SELECT o.code AS id, i.code AS "investorId", i.name AS "investorName", o.month, o.amount_cents AS "amountCents", o.due_date::text AS "dueDate", o.paid_on::text AS "paidOn",
         CASE WHEN o.paid_on IS NOT NULL THEN 'paid' WHEN o.due_date < $2::date THEN 'overdue' ELSE 'pending' END AS status
       FROM investor_payouts o JOIN investors i ON i.id = o.investor_id WHERE o.organization_id = $1 AND o.source = 'demo' ORDER BY o.month DESC, o.code`, [this.#org, today]);
  }

  listCases(): Promise<CustomerCase[]> {
    return this.#db.query<CustomerCase>(
      `SELECT k.code AS id, c.code AS "customerId", c.name AS "customerName", k.subject, k.opened_on::text AS "openedOn", k.resolved_on::text AS "resolvedOn",
         CASE WHEN k.resolved_on IS NULL THEN 'waiting' ELSE 'resolved' END AS status
       FROM customer_cases k JOIN customers c ON c.id = k.customer_id WHERE k.organization_id = $1 AND k.source = 'demo' ORDER BY k.opened_on DESC, k.code DESC`, [this.#org]);
  }

  /** Receita = um sétimo da semana de cada carro alugado no dia. Despesa = manutenção, no dia em que terminou. */
  listFinance(today: ISODate): Promise<FinanceDay[]> {
    return this.#db.query<FinanceDay>(
      `SELECT to_char(d, 'YYYY-MM-DD') AS date,
         (SELECT coalesce(round(sum(v.weekly_rate_cents) / 7.0), 0)::int FROM reservations r JOIN vehicles v ON v.id = r.vehicle_id
          WHERE r.organization_id = $1 AND r.source = 'demo' AND r.status IN ('picked_up', 'returned') AND d BETWEEN r.start_date AND r.end_date) AS "revenueCents",
         (SELECT coalesce(sum(m.cost_cents), 0)::int FROM maintenance_orders m
          WHERE m.organization_id = $1 AND m.source = 'demo' AND m.status = 'completed' AND m.end_date = d) AS "expenseCents"
       FROM generate_series($2::date - 13, $2::date, interval '1 day') AS d ORDER BY d`, [this.#org, today]);
  }

  /** Todos os carros. A posição dos alugados anda com o relógio. */
  async getTelemetry(today: ISODate, now = Date.now()): Promise<Telemetry> {
    const [vehicles, reservations] = [await this.listVehicles(), await this.listReservations(today)];
    const parked = { available: 0, maintenance: 0 };
    const tracked = vehicles.map((v, i): TrackedVehicle => {
      const base = { vehicleId: v.id, label: `${v.model} ${v.category} ${v.year}`, plate: v.plate, status: v.status };
      if (v.status !== 'rented') {
        const n = parked[v.status]++;
        const columns = v.status === 'available' ? 4 : 2;
        const area = v.status === 'available' ? LOT : SHOP;
        return { ...base, speedMph: 0, position: { x: area.x + (n % columns) * 5.5, y: area.y + Math.floor(n / columns) * 9 }, route: [], reservationId: null, returnDate: null };
      }
      const rental = reservations.find((r) => r.vehicleId === v.id && (r.status === 'active' || r.status === 'late'));
      const minute = now / 60_000 + i * 17;
      const stopped = Math.floor(minute / LAP_MINUTES + i) % 4 === 0; // de vez em quando está estacionado
      const { position, path } = along(ROUTES[i % ROUTES.length]!, stopped ? 1 : 0.15 + 0.85 * ((minute % LAP_MINUTES) / LAP_MINUTES));
      return { ...base, speedMph: stopped ? 0 : 24 + ((i * 7 + Math.floor(minute)) % 22), position, route: path, reservationId: rental?.id ?? null, returnDate: rental?.endDate ?? null };
    });
    return { vehicles: tracked };
  }
}
