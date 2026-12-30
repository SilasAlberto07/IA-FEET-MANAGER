import { createHash } from 'node:crypto';
import { addDays, daysBetween, demoMiles, type ISODate, type SimulationEvent } from '@fleet/shared';
import type { Queryable } from './client.ts';

/**
 * Locadora simulada. Os dados ficam no banco (source = 'demo') e o "mundo" anda um dia por vez:
 * carros saem e voltam, clientes pagam, oficina recebe e entrega. Nada aqui toca dados reais.
 */
const HISTORY_DAYS = 84;
const HORIZON_DAYS = 14;
const MAX_CATCH_UP_DAYS = 45;
/** Parte da receita que vai ao investidor. Número inventado: o percentual real está TBD. */
const INVESTOR_SHARE = 0.6;
const INVESTORS = 4;
const CARS_PER_INVESTOR = 2;
const SEGMENTS = ['rideshare', 'rideshare', 'delivery', 'au_pair'];
const SOURCE = 'demo';

const VERSIONS: [version: string, weeklyUsd: number][] = [['LE', 315], ['Hybrid LE', 350]];
const COLORS = ['Branco', 'Prata', 'Preto', 'Cinza', 'Azul', 'Vermelho'];
const SERVICES: [name: string, usd: number, days: number][] = [['Troca de óleo e filtros', 95, 1], ['Rodízio e balanceamento', 140, 1], ['Troca de freios', 420, 2], ['Revisão geral', 310, 2]];
const COMPLAINTS = ['Cobrança que o cliente não reconhece', 'Carro entregue com atraso', 'Ar-condicionado com pouca potência', 'Dúvida sobre a taxa de entrada'];
const CUSTOMERS = 24;
export const FLEET_SIZE = 12;

/** Número entre 0 e 1, sempre igual para as mesmas entradas. */
const chance = (...parts: (string | number)[]) => createHash('sha256').update(parts.join('|')).digest().readUInt32BE(0) / 2 ** 32;
const pick = <T>(list: readonly T[], value: number): T => list[Math.floor(value * list.length)]!;
const code = (prefix: string, n: number, digits = 3) => `${prefix}-${String(n).padStart(digits, '0')}`;

const COUNTED = { RES: 'reservations', PAY: 'payments', MNT: 'maintenance_orders', CASE: 'customer_cases', REP: 'investor_payouts' } as const;
async function nextCode(tx: Queryable, org: string, prefix: keyof typeof COUNTED): Promise<string> {
  const [row] = await tx.query<{ n: number }>(`SELECT count(*)::int + 1 AS n FROM ${COUNTED[prefix]} WHERE organization_id = $1 AND source = '${SOURCE}'`, [org]);
  return code(prefix, row!.n, 4);
}

interface Car { id: string; code: string; rate: number; odometer: number; nextMiles: number; nextDate: ISODate }
const cars = (tx: Queryable, org: string) => tx.query<Car>(
  `SELECT id, code, weekly_rate_cents AS rate, odometer_miles AS odometer, next_service_miles AS "nextMiles", next_service_date::text AS "nextDate"
   FROM vehicles WHERE organization_id = $1 AND source = '${SOURCE}' ORDER BY code`, [org]);

/** Uma locação de várias semanas, com uma cobrança por semana, no mesmo dia da semana da retirada. */
async function book(tx: Queryable, org: string, car: Car, start: ISODate, weeks: number, luck: number) {
  const [row] = await tx.query<{ id: string }>(
    `INSERT INTO reservations (organization_id, source, code, vehicle_id, customer_id, start_date, end_date, total_cents)
     VALUES ($1, '${SOURCE}', $2, $3, (SELECT id FROM customers WHERE organization_id = $1 AND source = '${SOURCE}' AND code = $4), $5, $6, $7) RETURNING id`,
    [org, await nextCode(tx, org, 'RES'), car.id, code('CUS', 1 + Math.floor(luck * CUSTOMERS)), start, addDays(start, weeks * 7 - 1), weeks * car.rate]);
  for (let week = 0; week < weeks; week++) {
    await tx.query(`INSERT INTO payments (organization_id, source, code, reservation_id, amount_cents, due_date) VALUES ($1, '${SOURCE}', $2, $3, $4, $5)`,
      [org, await nextCode(tx, org, 'PAY'), row!.id, car.rate, addDays(start, week * 7)]);
  }
}

/** Primeiro intervalo livre do carro, a partir de um dia. */
async function freeSlot(tx: Queryable, carId: string, from: ISODate, length: number): Promise<ISODate> {
  const busy = await tx.query<{ a: ISODate; b: ISODate }>(
    `SELECT start_date::text AS a, end_date::text AS b FROM reservations WHERE vehicle_id = $1 AND status IN ('booked', 'picked_up')
     UNION ALL SELECT start_date::text, end_date::text FROM maintenance_orders WHERE vehicle_id = $1 AND status <> 'completed'`, [carId]);
  for (let day = from; ; day = addDays(day, 1)) {
    if (!busy.some((x) => x.a <= addDays(day, length - 1) && x.b >= day)) return day;
  }
}

/** A oficina recebe o carro mesmo com contrato em andamento: o motorista usa um carro reserva. */
async function scheduleService(tx: Queryable, org: string, car: Car, from: ISODate) {
  const order = await nextCode(tx, org, 'MNT');
  const [service, usd, days] = pick(SERVICES, chance('service', order));
  await tx.query(`INSERT INTO maintenance_orders (organization_id, source, code, vehicle_id, service, start_date, end_date, cost_cents) VALUES ($1, '${SOURCE}', $2, $3, $4, $5, $6, $7)`,
    [org, order, car.id, service, from, addDays(from, days - 1), usd * 100]);
}

async function createWorld(tx: Queryable, org: string, day: ISODate) {
  for (let n = 1; n <= INVESTORS; n++) {
    await tx.query(`INSERT INTO investors (organization_id, source, code, name, email, joined_on) VALUES ($1, '${SOURCE}', $2, $3, $4, $5)`,
      [org, code('INV', n), `Demo Investor ${String(n).padStart(2, '0')}`, `investor${n}@example.com`, addDays(day, -30 * n)]);
  }
  for (let n = 1; n <= FLEET_SIZE; n++) {
    const [version, usd] = VERSIONS[(n - 1) % VERSIONS.length]!;
    const odometer = 9000 + Math.floor(chance('odometer', n) * 26000);
    const investor = Math.ceil(n / CARS_PER_INVESTOR);
    await tx.query(
      `INSERT INTO vehicles (organization_id, source, code, plate, make, model, year, category, color, odometer_miles, weekly_rate_cents, next_service_miles, next_service_date, investor_id)
       VALUES ($1, '${SOURCE}', $2, $3, 'Toyota', 'Corolla', $4, $5, $6, $7, $8, $9, $10, (SELECT id FROM investors WHERE organization_id = $1 AND source = '${SOURCE}' AND code = $11))`,
      [org, code('VEH', n), code('DEMO', n), 2022 + (n % 4), version, pick(COLORS, chance('color', n)), odometer, usd * 100,
        odometer + 900 + Math.floor(chance('miles', n) * 5000), addDays(day, 60 + Math.floor(chance('date', n) * 150)), investor <= INVESTORS ? code('INV', investor) : null]);
  }
  for (let n = 1; n <= CUSTOMERS; n++) {
    await tx.query(`INSERT INTO customers (organization_id, source, code, name, email, phone, segment) VALUES ($1, '${SOURCE}', $2, $3, $4, $5, $6)`,
      [org, code('CUS', n), `Demo Driver ${String(n).padStart(2, '0')}`, `driver${n}@example.com`, `(555) 555-01${String(n).padStart(2, '0')}`, SEGMENTS[n % SEGMENTS.length]]);
  }
}

/** No dia 1º, calcula o repasse do mês anterior de cada investidor, para pagar até o dia 5. */
async function createPayouts(tx: Queryable, org: string, day: ISODate) {
  const month = addDays(day, -1).slice(0, 7);
  for (const investor of await tx.query<{ id: string; cents: number }>(
    `SELECT i.id, coalesce(round(sum(p.amount_cents) * ${INVESTOR_SHARE}), 0)::int AS cents FROM investors i
     LEFT JOIN vehicles v ON v.investor_id = i.id LEFT JOIN reservations r ON r.vehicle_id = v.id AND r.status <> 'cancelled'
     LEFT JOIN payments p ON p.reservation_id = r.id AND to_char(p.paid_on, 'YYYY-MM') = $2
     WHERE i.organization_id = $1 AND i.source = '${SOURCE}' GROUP BY i.id, i.code ORDER BY i.code`, [org, month])) {
    await tx.query(`INSERT INTO investor_payouts (organization_id, source, code, investor_id, month, amount_cents, due_date) VALUES ($1, '${SOURCE}', $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [org, await nextCode(tx, org, 'REP'), investor.id, month, investor.cents, addDays(day, 4)]);
  }
}

async function liveDay(tx: Queryable, org: string, day: ISODate) {
  const mine = `organization_id = $1 AND source = '${SOURCE}'`;

  // Devoluções. Poucos clientes atrasam, por até dois dias.
  for (const r of await tx.query<{ id: string; code: string; end: ISODate }>(`SELECT id, code, end_date::text AS end FROM reservations WHERE ${mine} AND status = 'picked_up' AND end_date < $2`, [org, day])) {
    if (chance('late', r.code) >= 0.05 || r.end <= addDays(day, -3)) await tx.query("UPDATE reservations SET status = 'returned' WHERE id = $1", [r.id]);
  }
  // Oficina: entrega o que terminou e recebe o que estava marcado.
  for (const m of await tx.query<{ id: string; carId: string }>(`SELECT id, vehicle_id AS "carId" FROM maintenance_orders WHERE ${mine} AND status = 'in_progress' AND end_date < $2`, [org, day])) {
    await tx.query("UPDATE maintenance_orders SET status = 'completed' WHERE id = $1", [m.id]);
    await tx.query('UPDATE vehicles SET next_service_miles = odometer_miles + 5000, next_service_date = $2::date + 180 WHERE id = $1', [m.carId, day]);
  }
  await tx.query(`UPDATE maintenance_orders SET status = 'in_progress' WHERE ${mine} AND status = 'scheduled' AND start_date <= $2`, [org, day]);
  // Retiradas. Se o carro ainda está com outro motorista, a locação cai.
  for (const r of await tx.query<{ id: string; carId: string }>(`SELECT id, vehicle_id AS "carId" FROM reservations WHERE ${mine} AND status = 'booked' AND start_date <= $2 ORDER BY code`, [org, day])) {
    const busy = await tx.query("SELECT 1 FROM reservations WHERE vehicle_id = $1 AND status = 'picked_up'", [r.carId]);
    await tx.query('UPDATE reservations SET status = $2 WHERE id = $1', [r.id, busy.length ? 'cancelled' : 'picked_up']);
  }
  // Cobrança semanal. Alguns motoristas atrasam até dez dias.
  for (const p of await tx.query<{ id: string; code: string; due: ISODate }>(`SELECT id, code, due_date::text AS due FROM payments WHERE ${mine} AND paid_on IS NULL AND due_date <= $2`, [org, day])) {
    if (chance('pay', p.code) >= 0.06 || p.due <= addDays(day, -10)) await tx.query('UPDATE payments SET paid_on = $2 WHERE id = $1', [p.id, day]);
  }
  if (day.endsWith('-01')) await createPayouts(tx, org, day);
  await tx.query(`UPDATE investor_payouts SET paid_on = $2 WHERE ${mine} AND paid_on IS NULL AND due_date = $2`, [org, day]);
  // Reclamações antigas se encerram; de vez em quando chega uma nova.
  await tx.query(`UPDATE customer_cases SET resolved_on = $2 WHERE ${mine} AND resolved_on IS NULL AND opened_on <= $2::date - 5`, [org, day]);
  if (chance('case', day) < 0.1) await openCase(tx, org, day);

  const out = new Set((await tx.query<{ id: string }>(`SELECT vehicle_id AS id FROM reservations WHERE ${mine} AND status = 'picked_up'`, [org])).map((r) => r.id));
  const inShop = new Set((await tx.query<{ id: string }>(`SELECT vehicle_id AS id FROM maintenance_orders WHERE ${mine} AND status <> 'completed'`, [org])).map((r) => r.id));
  for (const car of await cars(tx, org)) {
    if (out.has(car.id)) {
      car.odometer += demoMiles(car.code, day);
      await tx.query('UPDATE vehicles SET odometer_miles = $2 WHERE id = $1', [car.id, car.odometer]);
    }
    // Se ninguém marca a revisão vencida, a oficina simulada marca depois de um tempo.
    if (!inShop.has(car.id) && (car.odometer >= car.nextMiles + 350 || car.nextDate <= addDays(day, -4))) await scheduleService(tx, org, car, addDays(day, 1));
    // Novo motorista depois que o contrato atual termina.
    const [last] = await tx.query<{ end: ISODate | null }>("SELECT max(end_date)::text AS end FROM reservations WHERE vehicle_id = $1 AND status <> 'cancelled'", [car.id]);
    let next = addDays(last?.end && last.end >= day ? last.end : day, 1 + Math.floor(chance('gap', car.code, last?.end ?? day) * 3));
    while (next <= addDays(day, HORIZON_DAYS)) {
      const weeks = 2 + Math.floor(chance('weeks', car.code, next) * 9);
      const start = await freeSlot(tx, car.id, next, weeks * 7);
      await book(tx, org, car, start, weeks, chance('customer', car.code, start));
      next = addDays(start, weeks * 7 + Math.floor(chance('gap', car.code, start) * 5));
    }
  }
}

async function openCase(tx: Queryable, org: string, day: ISODate): Promise<boolean> {
  const [who] = await tx.query<{ id: string }>(
    `SELECT customer_id AS id FROM reservations WHERE organization_id = $1 AND source = '${SOURCE}' AND status = 'picked_up' ORDER BY code LIMIT 1`, [org]);
  if (!who) return false;
  const number = await nextCode(tx, org, 'CASE');
  await tx.query(`INSERT INTO customer_cases (organization_id, source, code, customer_id, subject, opened_on) VALUES ($1, '${SOURCE}', $2, $3, $4, $5)`,
    [org, number, who.id, pick(COMPLAINTS, chance('subject', number)), day]);
  return true;
}

/** Leva a simulação até hoje. Na primeira vez, cria a locadora e um mês de história. */
export async function advanceSimulation(tx: Queryable, org: string, today: ISODate): Promise<void> {
  const [state] = await tx.query<{ through: ISODate | null }>('SELECT simulated_through::text AS through FROM monitor_state WHERE organization_id = $1', [org]);
  if (state?.through && state.through >= today) return;
  const isNew = !state?.through;
  let day = isNew ? addDays(today, -HISTORY_DAYS) : addDays(state!.through!, 1);
  if (daysBetween(day, today) > MAX_CATCH_UP_DAYS) day = addDays(today, -MAX_CATCH_UP_DAYS); // computador muito tempo desligado
  if (isNew) await createWorld(tx, org, day);
  for (; day <= today; day = addDays(day, 1)) await liveDay(tx, org, day);
  // Na estreia, alguns problemas garantidos, para a vigilância ter o que mostrar.
  if (isNew) for (const event of ['late_return', 'payment_overdue', 'maintenance_due', 'complaint_waiting', 'payout_overdue'] as const) await simulateEvent(tx, org, today, event);
  await tx.query('INSERT INTO monitor_state (organization_id, simulated_through) VALUES ($1, $2) ON CONFLICT (organization_id) DO UPDATE SET simulated_through = excluded.simulated_through', [org, today]);
}

/** Provoca um problema. Devolve false se não houver onde. */
export async function simulateEvent(tx: Queryable, org: string, today: ISODate, event: SimulationEvent): Promise<boolean> {
  const mine = `organization_id = $1 AND source = '${SOURCE}'`;
  if (event === 'late_return') {
    return (await tx.query(
      `UPDATE reservations SET end_date = $2::date - 1 WHERE id = (SELECT id FROM reservations WHERE ${mine} AND status = 'picked_up' AND end_date >= $2 AND start_date < $2 ORDER BY end_date, code LIMIT 1) RETURNING id`, [org, today])).length > 0;
  }
  if (event === 'reservation_conflict') {
    // A última locação de um carro: a nova começa no dia em que ela termina.
    const [last] = await tx.query<{ carId: string; end: ISODate }>(
      `SELECT vehicle_id AS "carId", max(end_date)::text AS end FROM reservations WHERE ${mine} AND status IN ('booked', 'picked_up') GROUP BY vehicle_id HAVING max(end_date) > $2 ORDER BY max(end_date), vehicle_id LIMIT 1`, [org, today]);
    const car = last && (await cars(tx, org)).find((c) => c.id === last.carId);
    if (!last || !car) return false;
    await book(tx, org, car, last.end, 2, chance('conflict', last.end));
    return true;
  }
  if (event === 'payment_overdue') {
    // Um motorista em dia deixa de pagar a última semana.
    return (await tx.query(
      `UPDATE payments SET paid_on = NULL WHERE id = (
         SELECT p.id FROM payments p JOIN reservations r ON r.id = p.reservation_id AND r.status = 'picked_up'
         WHERE p.${mine.replace(' AND ', ' AND p.')} AND p.paid_on IS NOT NULL AND p.due_date < $2
           AND NOT EXISTS (SELECT 1 FROM payments o WHERE o.reservation_id = r.id AND o.paid_on IS NULL AND o.due_date < $2)
         ORDER BY p.due_date DESC, p.code LIMIT 1) RETURNING id`, [org, today])).length > 0;
  }
  if (event === 'payout_overdue') {
    return (await tx.query(
      `UPDATE investor_payouts SET paid_on = NULL, due_date = $2::date - 2 WHERE id = (
         SELECT id FROM investor_payouts WHERE ${mine} AND paid_on IS NOT NULL AND amount_cents > 0 ORDER BY month DESC, code LIMIT 1) RETURNING id`, [org, today])).length > 0;
  }
  if (event === 'maintenance_due') {
    return (await tx.query(
      `UPDATE vehicles SET next_service_miles = odometer_miles - 120 WHERE id = (
         SELECT v.id FROM vehicles v WHERE v.${mine.replace(' AND ', ' AND v.')} AND v.next_service_miles > v.odometer_miles + 500 AND v.next_service_date > $2::date + 7
           AND NOT EXISTS (SELECT 1 FROM maintenance_orders m WHERE m.vehicle_id = v.id AND m.status <> 'completed') ORDER BY v.code DESC LIMIT 1) RETURNING id`, [org, today])).length > 0;
  }
  if (event === 'complaint_waiting') return openCase(tx, org, addDays(today, -2));
  // inconsistency: valor da reserva diferente do que foi cobrado
  return (await tx.query(
    `UPDATE reservations SET total_cents = total_cents + 4500 WHERE id = (
       SELECT r.id FROM reservations r WHERE r.total_cents = (SELECT sum(p.amount_cents) FROM payments p WHERE p.reservation_id = r.id) AND r.${mine.replace(' AND ', ' AND r.')} AND r.status = 'returned' ORDER BY r.code DESC LIMIT 1) RETURNING id`, [org])).length > 0;
}

/** Aplica, na locadora simulada, a solução que um dia o agente responsável executará. */
export async function simulateFix(tx: Queryable, org: string, today: ISODate, rule: string, entity: string): Promise<boolean> {
  const one = `organization_id = $1 AND source = '${SOURCE}' AND code = $2`;
  const run = async (sql: string, params: unknown[]) => (await tx.query(sql, params)).length > 0;
  switch (rule) {
    case 'late_return': return run(`UPDATE reservations SET status = 'returned' WHERE ${one} AND status = 'picked_up' RETURNING id`, [org, entity]);
    case 'reservation_conflict': return run(`UPDATE reservations SET status = 'cancelled' WHERE ${one} AND status = 'booked' RETURNING id`, [org, entity]);
    case 'payment_overdue': return run(`UPDATE payments p SET paid_on = $3 FROM reservations r WHERE r.id = p.reservation_id AND r.organization_id = $1 AND r.source = '${SOURCE}' AND r.code = $2
      AND p.paid_on IS NULL AND p.due_date < $3 RETURNING p.id`, [org, entity, today]);
    case 'payout_overdue': return run(`UPDATE investor_payouts SET paid_on = $3 WHERE ${one} AND paid_on IS NULL RETURNING id`, [org, entity, today]);
    case 'complaint_waiting': return run(`UPDATE customer_cases SET resolved_on = $3 WHERE ${one} AND resolved_on IS NULL RETURNING id`, [org, entity, today]);
    case 'inconsistency': return run(`UPDATE reservations SET total_cents = (SELECT sum(amount_cents) FROM payments WHERE reservation_id = reservations.id) WHERE ${one} RETURNING id`, [org, entity]);
    case 'maintenance_due': {
      const car = (await cars(tx, org)).find((c) => c.code === entity);
      if (!car) return false;
      await scheduleService(tx, org, car, addDays(today, 1));
      return true;
    }
    default: return false;
  }
}
