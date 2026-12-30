import { addDays, daysBetween, type CustomerCase, type FinanceDay, type ISODate, type MaintenanceOrder, type Payment, type Payout, type Reservation, type Severity, type Vehicle } from '@fleet/shared';

/**
 * Regras da vigilância. São contas simples sobre os dados, sem IA: rápidas, sem custo e sempre iguais.
 * Cada regra aponta o agente responsável. Os textos são em português, a língua interna da empresa.
 */
export interface Snapshot { vehicles: Vehicle[]; reservations: Reservation[]; maintenance: MaintenanceOrder[]; payments: Payment[]; payouts: Payout[]; cases: CustomerCase[]; finance: FinanceDay[] }
export interface Detected { rule: string; key: string; entity: string | null; agent: string; severity: Severity; title: string; detail: string }

const SERVICE_MILES = 500;
const SERVICE_DAYS = 7;
const IDLE_DAYS = 5;
const CONTRACT_END_DAYS = 7;
const PAYOUT_DAYS = 3;
const REVENUE_CHANGE_PERCENT = 20;
const usd = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' }).format(cents / 100);
const day = (iso: ISODate) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const plural = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const overlaps = (a: { startDate: ISODate; endDate: ISODate }, b: { startDate: ISODate; endDate: ISODate }) => a.startDate <= b.endDate && b.startDate <= a.endDate;

export function detect({ vehicles, reservations, maintenance, payments, payouts, cases, finance }: Snapshot, today: ISODate): Detected[] {
  const found: Detected[] = [];
  const add = (rule: string, entity: string | null, agent: string, severity: Severity, title: string, detail: string, key = `${rule}:${entity ?? 'empresa'}`) =>
    found.push({ rule, key, entity, agent, severity, title, detail });
  const openOrders = maintenance.filter((m) => m.status !== 'completed');
  const live = reservations.filter((r) => r.status === 'active' || r.status === 'late' || r.status === 'upcoming');

  // James: revisão perto ou vencida, sem oficina marcada
  for (const v of vehicles) {
    if (openOrders.some((m) => m.vehicleId === v.id)) continue;
    const miles = v.nextServiceMiles - v.odometerMiles;
    const days = daysBetween(today, v.nextServiceDate);
    if (miles > SERVICE_MILES && days > SERVICE_DAYS) continue;
    const overdue = miles <= 0 || days < 0;
    const reason = miles <= 0 ? `Passou ${-miles} milhas do limite.` : days < 0 ? `Venceu há ${plural(-days)}.` : miles <= SERVICE_MILES ? `Faltam ${miles} milhas.` : `Faltam ${plural(days)}.`;
    add('maintenance_due', v.id, 'maintenance', overdue ? 'critical' : 'warning', `${v.plate}: revisão ${overdue ? 'vencida' : 'próxima'}`, `${reason} Nenhuma oficina marcada.`);
  }
  // Michael: duas reservas para o mesmo carro, ou reserva durante a oficina
  for (const [i, a] of live.entries()) {
    for (const b of live.slice(i + 1)) {
      if (a.vehicleId !== b.vehicleId || !overlaps(a, b)) continue;
      const [first, second] = a.id < b.id ? [a, b] : [b, a];
      add('reservation_conflict', second.id, 'reservations', 'critical', `${first.vehicleLabel}: duas locações no mesmo período`, `${first.id} (${day(first.startDate)} a ${day(first.endDate)}) e ${second.id} (${day(second.startDate)} a ${day(second.endDate)}).`, `reservation_conflict:${first.id}:${second.id}`);
    }
    const shop = a.status === 'upcoming' && openOrders.find((m) => m.vehicleId === a.vehicleId && overlaps(a, m));
    if (shop) add('shop_conflict', a.id, 'reservations', 'warning', `${a.vehicleLabel}: locação durante a oficina`, `${a.id} começa em ${day(a.startDate)}, e o carro fica na oficina até ${day(shop.endDate)}.`);
  }
  // Michael: devolução atrasada
  for (const r of reservations.filter((x) => x.status === 'late')) {
    add('late_return', r.id, 'reservations', 'critical', `${r.vehicleLabel}: devolução atrasada`, `${r.id} deveria ter voltado em ${day(r.endDate)}, há ${plural(daysBetween(r.endDate, today))}.`);
  }
  // Michael: contrato perto do fim, para combinar renovação ou devolução
  for (const x of reservations.filter((x) => x.status === 'active' && daysBetween(today, x.endDate) <= CONTRACT_END_DAYS)) {
    const left = daysBetween(today, x.endDate);
    add('contract_ending', x.id, 'reservations', 'info', `${x.vehicleLabel}: contrato termina ${left === 0 ? 'hoje' : `em ${plural(left)}`}`, `${x.id}. Confirmar renovação ou devolução.`);
  }
  // David: carro preso na oficina, ou parado sem reserva
  for (const m of openOrders.filter((x) => x.status === 'in_progress' && x.endDate < today)) {
    add('vehicle_down', m.vehicleId, 'fleet', 'warning', `${m.vehicleLabel}: oficina atrasada`, `${m.service} deveria ter terminado em ${day(m.endDate)}.`);
  }
  for (const v of vehicles.filter((x) => x.status === 'available')) {
    const past = reservations.filter((r) => r.vehicleId === v.id && r.status === 'completed').map((r) => r.endDate).sort().at(-1);
    const next = live.filter((r) => r.vehicleId === v.id).map((r) => r.startDate).sort()[0];
    if (past && daysBetween(past, today) >= IDLE_DAYS && (!next || next > addDays(today, 2))) {
      add('vehicle_idle', v.id, 'fleet', 'info', `${v.plate}: parado há ${plural(daysBetween(past, today))}`, next ? `Próxima locação só em ${day(next)}.` : 'Sem nenhuma locação futura.');
    }
  }
  // Emily: semanas em atraso. Um alerta por motorista, não um por cobrança.
  const overdue = payments.filter((x) => x.status === 'overdue');
  for (const rental of new Set(overdue.map((p) => p.reservationId))) {
    const weeks = overdue.filter((p) => p.reservationId === rental);
    const late = daysBetween(weeks.map((p) => p.dueDate).sort()[0]!, today);
    add('payment_overdue', rental, 'finance', weeks.length >= 2 || late >= 7 ? 'critical' : 'warning',
      `${reservations.find((x) => x.id === rental)?.vehicleLabel ?? rental}: ${weeks.length} ${weeks.length === 1 ? 'semana' : 'semanas'} em atraso`, `${usd(weeks.reduce((s, p) => s + p.amountCents, 0))} da locação ${rental}, há ${plural(late)}.`);
  }
  // Olivia: repasse de investidor perto do prazo ou atrasado
  for (const p of payouts.filter((x) => x.status !== 'paid' && daysBetween(today, x.dueDate) <= PAYOUT_DAYS)) {
    const late = p.status === 'overdue';
    add(late ? 'payout_overdue' : 'payout_due', p.id, 'investors', late ? 'critical' : 'warning', `Repasse ${late ? 'atrasado' : 'próximo'}: ${p.investorName}`, `${usd(p.amountCents)}, referente a ${p.month.slice(5)}/${p.month.slice(0, 4)}, com prazo em ${day(p.dueDate)}.`);
  }
  // Sarah: reclamação esperando
  for (const c of cases.filter((x) => x.status === 'waiting' && x.openedOn < today)) {
    const waiting = daysBetween(c.openedOn, today);
    add('complaint_waiting', c.id, 'customer_service', waiting >= 3 ? 'critical' : 'warning', 'Cliente esperando resposta', `${c.id}: ${c.subject}. Aberta há ${plural(waiting)}.`);
  }
  // Daniel: valores que não batem
  for (const r of reservations.filter((x) => x.status !== 'cancelled')) {
    const charged = payments.filter((p) => p.reservationId === r.id).reduce((s, p) => s + p.amountCents, 0);
    if (charged !== r.totalCents) add('inconsistency', r.id, 'auditor', 'warning', `${r.id}: valor não confere`, `A locação soma ${usd(r.totalCents)}, mas foram cobrados ${usd(charged)}.`);
  }
  // Alexandra: receita da semana contra a anterior.
  const sum = (list: FinanceDay[]) => list.reduce((s, f) => s + f.revenueCents, 0);
  const [now, before] = [sum(finance.slice(-7)), sum(finance.slice(-14, -7))];
  if (before > 0 && Math.abs(now - before) * 100 >= before * REVENUE_CHANGE_PERCENT) {
    const percent = Math.round((now / before - 1) * 100);
    add('revenue_change', null, 'business_intelligence', percent < 0 ? 'warning' : 'info', `Receita ${percent < 0 ? 'caiu' : 'subiu'} ${Math.abs(percent)}% na semana`, `${usd(now)} nos últimos 7 dias, contra ${usd(before)} nos 7 anteriores.`, `revenue_change:${percent < 0 ? 'queda' : 'alta'}`);
  }
  return found;
}
