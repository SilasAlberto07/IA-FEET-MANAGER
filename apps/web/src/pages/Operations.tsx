import type { Customer, CustomerCase, DailyReport, FinanceDay, Investor, MaintenanceOrder, Payment, Payout, Reservation, Sourced, Vehicle } from '@fleet/shared';
import { RevenueChart } from '../components/RevenueChart.tsx';
import { DataTable, isDemo, Load, Page, Panel, Status, type Column } from '../components/ui.tsx';
import { useApi } from '../lib/api.ts';
import { useI18n, type Key } from '../lib/i18n.ts';
import { useSession } from '../lib/session.ts';

function ListPage<T extends { id: string }>({ title, path, columns, statusOf }: { title: Key; path: string; columns: Column<T>[]; statusOf?: (row: T) => string }) {
  const { t } = useI18n();
  const load = useApi<Sourced<T[]>>(path);
  return <Page title={t(title)} demo={isDemo(load.data)}><Load from={load}>{(r) => <div className="panel flush"><DataTable rows={r.data} columns={columns} label={t(title)} statusOf={statusOf} /></div>}</Load></Page>;
}

export function Fleet() {
  const { t, money, number, day } = useI18n();
  const { can } = useSession();
  return <ListPage<Vehicle> title="nav.fleet" path="/fleet" statusOf={(v) => v.status} columns={[
    { title: 'col.vehicle', main: true, cell: (v) => `${v.make} ${v.model}` }, { title: 'col.plate', cell: (v) => v.plate }, { title: 'col.version', cell: (v) => v.category }, { title: 'col.color', cell: (v) => v.color }, { title: 'col.year', cell: (v) => v.year },
    { title: 'col.odometer', numeric: true, cell: (v) => `${number(v.odometerMiles)} mi` },
    { title: 'col.nextService', cell: (v) => `${number(v.nextServiceMiles)} mi ${t('col.or')} ${day(v.nextServiceDate)}` },
    ...(can('investors:read') ? [{ title: 'col.investor' as const, cell: (v: Vehicle) => v.investorName ?? t('investors.company') }] : []),
    { title: 'col.rate', numeric: true, cell: (v) => money(v.weeklyRateCents) }, { title: 'col.status', cell: (v) => <Status value={v.status} /> },
  ]} />;
}
export function Reservations() {
  const { t, day, money } = useI18n();
  return <ListPage<Reservation> title="nav.reservations" path="/reservations" statusOf={(r) => r.status} columns={[
    { title: 'col.vehicle', main: true, cell: (r) => r.vehicleLabel }, { title: 'col.id', cell: (r) => r.id }, { title: 'col.customer', cell: (r) => r.customerName ?? <span className="muted">{t('restricted')}</span> },
    { title: 'col.start', cell: (r) => day(r.startDate) }, { title: 'col.end', cell: (r) => day(r.endDate) },
    { title: 'col.total', numeric: true, cell: (r) => money(r.totalCents) }, { title: 'col.status', cell: (r) => <Status value={r.status} /> },
  ]} />;
}
export function Customers() {
  const { t, tv, day } = useI18n();
  const cases = useApi<Sourced<CustomerCase[]>>('/cases');
  return (
    <div className="stack">
      <ListPage<Customer> title="nav.customers" path="/customers" columns={[
        { title: 'col.name', main: true, cell: (c) => c.name }, { title: 'col.segment', cell: (c) => tv('segment', c.segment) }, { title: 'col.email', cell: (c) => c.email }, { title: 'col.phone', cell: (c) => c.phone }, { title: 'col.bookings', numeric: true, cell: (c) => c.reservations },
      ]} />
      <Panel title={t('customers.cases')} demo={isDemo(cases.data)} className="flush"><Load from={cases}>{(r) => <DataTable label={t('customers.cases')} rows={r.data} statusOf={(c) => c.status} columns={[
        { title: 'col.subject', main: true, cell: (c) => c.subject }, { title: 'col.id', cell: (c) => c.id }, { title: 'col.customer', cell: (c) => c.customerName }, { title: 'col.opened', cell: (c) => day(c.openedOn) }, { title: 'col.status', cell: (c) => <Status value={c.status} /> },
      ]} />}</Load></Panel>
    </div>
  );
}
export function Maintenance() {
  const { day, money } = useI18n();
  return <ListPage<MaintenanceOrder> title="nav.maintenance" path="/maintenance" statusOf={(m) => m.status} columns={[
    { title: 'col.vehicle', main: true, cell: (m) => m.vehicleLabel }, { title: 'col.service', cell: (m) => m.service }, { title: 'col.start', cell: (m) => day(m.startDate) },
    { title: 'col.end', cell: (m) => day(m.endDate) }, { title: 'col.cost', numeric: true, cell: (m) => money(m.costCents) }, { title: 'col.status', cell: (m) => <Status value={m.status} /> },
  ]} />;
}
/** Primeiro o que está atrasado, depois o mais recente. Cobranças que só vencem daqui a mais de uma semana ficam fora. */
function chargesFirst(list: Payment[]): Payment[] {
  const soon = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  return list.filter((p) => p.status !== 'pending' || p.dueDate <= soon).sort((a, b) => Number(b.status === 'overdue') - Number(a.status === 'overdue') || b.dueDate.localeCompare(a.dueDate));
}
export function Investors() {
  const { t, day, money } = useI18n();
  const load = useApi<Sourced<{ investors: Investor[]; payouts: Payout[] }>>('/investors');
  const demo = isDemo(load.data);
  return (
    <Page title={t('nav.investors')} demo={demo}><Load from={load}>{({ data }) => (
      <div className="stack">
        {demo && <p className="muted">{t('investors.note')}</p>}
        <Panel title={t('investors.list')} className="flush"><DataTable label={t('investors.list')} rows={data.investors} columns={[
          { title: 'col.name', main: true, cell: (i) => i.name }, { title: 'col.email', cell: (i) => i.email }, { title: 'col.since', cell: (i) => day(i.joinedOn) }, { title: 'col.cars', numeric: true, cell: (i) => i.vehicles }, { title: 'col.monthRevenue', numeric: true, cell: (i) => money(i.monthRevenueCents) },
        ]} /></Panel>
        <Panel title={t('investors.payouts')} className="flush"><DataTable label={t('investors.payouts')} rows={data.payouts} statusOf={(p) => p.status} columns={[
          { title: 'col.investor', main: true, cell: (p) => p.investorName }, { title: 'col.month', cell: (p) => `${p.month.slice(5)}/${p.month.slice(0, 4)}` }, { title: 'col.due', cell: (p) => day(p.dueDate) }, { title: 'col.paidOn', cell: (p) => (p.paidOn ? day(p.paidOn) : '–') },
          { title: 'col.amount', numeric: true, cell: (p) => money(p.amountCents) }, { title: 'col.status', cell: (p) => <Status value={p.status} /> },
        ]} /></Panel>
      </div>
    )}</Load></Page>
  );
}
export function Finance() {
  const { t, day, money } = useI18n();
  const load = useApi<Sourced<FinanceDay[]>>('/finance');
  const payments = useApi<Sourced<Payment[]>>('/payments');
  const demo = isDemo(load.data);
  return (
    <Page title={t('nav.finance')} demo={demo}><Load from={load}>{({ data }) => {
      const revenue = data.reduce((s, d) => s + d.revenueCents, 0);
      const expense = data.reduce((s, d) => s + d.expenseCents, 0);
      return (
        <div className="stack">
          <dl className="figures three">
            <div><dt>{t('finance.revenue14')}</dt><dd>{money(revenue)}</dd></div>
            <div><dt>{t('finance.expense14')}</dt><dd>{money(expense)}</dd></div>
            <div><dt>{t('finance.net14')}</dt><dd>{money(revenue - expense)}</dd></div>
          </dl>
          <p className="muted">{t('finance.note')}</p>
          <Panel title={t('dash.revenue')} hint={t('dash.revenueHint')} demo={demo}><RevenueChart days={data} /></Panel>
          <Panel title={t('finance.payments')} demo={isDemo(payments.data)} className="flush"><Load from={payments}>{(r) => <DataTable label={t('finance.payments')} rows={chargesFirst(r.data)} statusOf={(p) => p.status} columns={[
            { title: 'col.id', main: true, cell: (p) => p.id }, { title: 'col.reservation', cell: (p) => p.reservationId }, { title: 'col.due', cell: (p) => day(p.dueDate) }, { title: 'col.paidOn', cell: (p) => (p.paidOn ? day(p.paidOn) : '–') },
            { title: 'col.amount', numeric: true, cell: (p) => money(p.amountCents) }, { title: 'col.status', cell: (p) => <Status value={p.status} /> },
          ]} />}</Load></Panel>
          <Panel title={t('finance.byDay')} demo={demo} className="flush"><DataTable label={t('finance.byDay')} rows={data.map((d) => ({ ...d, id: d.date })).reverse()} columns={[
            { title: 'col.date', main: true, cell: (d) => day(d.date) }, { title: 'col.revenue', numeric: true, cell: (d) => money(d.revenueCents) },
            { title: 'col.expense', numeric: true, cell: (d) => money(d.expenseCents) }, { title: 'col.net', numeric: true, cell: (d) => money(d.revenueCents - d.expenseCents) },
          ]} /></Panel>
        </div>
      );
    }}</Load></Page>
  );
}
export function Reports() {
  const { t, longDay, money } = useI18n();
  const load = useApi<Sourced<DailyReport>>('/reports/daily');
  const line = (label: Key, value: string | number) => <div><dt>{t(label)}</dt><dd>{value}</dd></div>;
  return (
    <Page title={t('nav.reports')} demo={isDemo(load.data)}><Load from={load}>{({ data: r }) => (
      <article className="panel report">
        <h2>{t('report.title')}</h2><p>{longDay(r.date)}</p><p className="muted">{t('report.preview')}</p>
        <h3>{t('report.alerts')}</h3>
        <dl className="lines">{line('report.critical', r.alerts.critical)}{line('report.warning', r.alerts.warning)}{line('report.info', r.alerts.info)}</dl>
        <h3>{t('report.fleet')}</h3>
        <dl className="lines">{line('report.vehicles', r.summary.vehicles)}{line('dash.rented', r.summary.rented)}{line('dash.available', r.summary.available)}{line('dash.shop', r.summary.maintenance)}{line('report.openShop', r.openMaintenance)}</dl>
        <h3>{t('report.movement')}</h3>
        <dl className="lines">{line('dash.pickups', r.summary.pickupsToday)}{line('dash.returns', r.summary.returnsToday)}</dl>
        {r.finance && <><h3>{t('nav.finance')}</h3><dl className="lines">{line('report.revenueToday', money(r.finance.revenueCents))}{line('report.expenseToday', money(r.finance.expenseCents))}</dl></>}
      </article>
    )}</Load></Page>
  );
}
