import type { Customer, DailyReport, FinanceDay, MaintenanceOrder, Reservation, Sourced, Vehicle } from '@fleet/shared';
import { RevenueChart } from '../components/RevenueChart.tsx';
import { DataTable, isDemo, Load, Page, Panel, Status, type Column } from '../components/ui.tsx';
import { useApi } from '../lib/api.ts';
import { useI18n, type Key } from '../lib/i18n.ts';

function ListPage<T extends { id: string }>({ title, path, columns, statusOf }: { title: Key; path: string; columns: Column<T>[]; statusOf?: (row: T) => string }) {
  const { t } = useI18n();
  const load = useApi<Sourced<T[]>>(path);
  return <Page title={t(title)} demo={isDemo(load.data)}><Load from={load}>{(r) => <div className="panel flush"><DataTable rows={r.data} columns={columns} label={t(title)} statusOf={statusOf} /></div>}</Load></Page>;
}

export function Fleet() {
  const { money, number } = useI18n();
  return <ListPage<Vehicle> title="nav.fleet" path="/fleet" statusOf={(v) => v.status} columns={[
    { title: 'col.vehicle', main: true, cell: (v) => `${v.make} ${v.model}` }, { title: 'col.plate', cell: (v) => v.plate }, { title: 'col.year', cell: (v) => v.year },
    { title: 'col.category', cell: (v) => v.category }, { title: 'col.odometer', numeric: true, cell: (v) => `${number(v.odometerMiles)} mi` },
    { title: 'col.rate', numeric: true, cell: (v) => money(v.dailyRateCents) }, { title: 'col.status', cell: (v) => <Status value={v.status} /> },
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
  return <ListPage<Customer> title="nav.customers" path="/customers" columns={[
    { title: 'col.name', main: true, cell: (c) => c.name }, { title: 'col.email', cell: (c) => c.email }, { title: 'col.phone', cell: (c) => c.phone }, { title: 'col.bookings', numeric: true, cell: (c) => c.reservations },
  ]} />;
}
export function Maintenance() {
  const { day, money } = useI18n();
  return <ListPage<MaintenanceOrder> title="nav.maintenance" path="/maintenance" statusOf={(m) => m.status} columns={[
    { title: 'col.vehicle', main: true, cell: (m) => m.vehicleLabel }, { title: 'col.service', cell: (m) => m.service }, { title: 'col.start', cell: (m) => day(m.startDate) },
    { title: 'col.end', cell: (m) => day(m.endDate) }, { title: 'col.cost', numeric: true, cell: (m) => money(m.costCents) }, { title: 'col.status', cell: (m) => <Status value={m.status} /> },
  ]} />;
}
export function Finance() {
  const { t, day, money } = useI18n();
  const load = useApi<Sourced<FinanceDay[]>>('/finance');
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
        <h3>{t('report.fleet')}</h3>
        <dl className="lines">{line('report.vehicles', r.summary.vehicles)}{line('dash.rented', r.summary.rented)}{line('dash.available', r.summary.available)}{line('dash.shop', r.summary.maintenance)}{line('report.openShop', r.openMaintenance)}</dl>
        <h3>{t('report.movement')}</h3>
        <dl className="lines">{line('dash.pickups', r.summary.pickupsToday)}{line('dash.returns', r.summary.returnsToday)}</dl>
        {r.finance && <><h3>{t('nav.finance')}</h3><dl className="lines">{line('report.revenueToday', money(r.finance.revenueCents))}{line('report.expenseToday', money(r.finance.expenseCents))}</dl></>}
      </article>
    )}</Load></Page>
  );
}
