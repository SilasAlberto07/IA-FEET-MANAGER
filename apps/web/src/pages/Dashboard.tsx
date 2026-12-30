import type { Approval, Dashboard as Data, Sourced } from '@fleet/shared';
import { useState, type ReactNode } from 'react';
import { FleetBoard } from '../components/FleetBoard.tsx';
import { FleetMap } from '../components/FleetMap.tsx';
import { GlowLine, Rings, StatusBars } from '../components/charts.tsx';
import { DemoTag, ErrorNote, isDemo, Load, Panel, Status } from '../components/ui.tsx';
import { api, RequestError, useApi } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';
import { useSession } from '../lib/session.ts';

function Approvals({ items, onDecided }: { items: Approval[]; onDecided: () => Promise<void> }) {
  const { t } = useI18n();
  const { can } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError>();
  async function decide(id: string, decision: 'approved' | 'rejected') {
    setBusy(true);
    setError(undefined);
    try { await api(`/approvals/${id}/decision`, { method: 'POST', body: { decision } }); } catch (e) { if (e instanceof RequestError) setError(e); }
    await onDecided();
    setBusy(false);
  }
  return (
    <>
      {error && <ErrorNote error={error} />}
      {items.length === 0 ? <p className="muted">{t('dash.noApprovals')}</p> : (
        <ul className="items">{items.map((a) => (
          <li key={a.id}>
            <h3>{a.title}</h3><p>{a.description}</p>
            {a.requestedBy && <p className="muted">{t('dash.requestedBy')} {a.requestedBy}</p>}
            {can('approvals:decide') && <div className="actions">
              <button className="button primary" disabled={busy} aria-label={`${t('dash.approve')}: ${a.title}`} onClick={() => void decide(a.id, 'approved')}>{t('dash.approve')}</button>
              <button className="button" disabled={busy} aria-label={`${t('dash.reject')}: ${a.title}`} onClick={() => void decide(a.id, 'rejected')}>{t('dash.reject')}</button>
            </div>}
          </li>
        ))}</ul>
      )}
    </>
  );
}

const BADGES = {
  car: 'M3 16v-4l3-1 2-5h8l2 5 3 1v4zM7 16v2M17 16v2M6 11h12', road: 'M6 18L18 6M18 6h-5M18 6v5M6 18h5M6 18v-5',
  fuel: 'M5 20V5h8v15M4 20h10M5 11h8M13 9h2l3 3v5a1.500 1.500 0 0 0 3 0V9l-3-3', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
};
function Kpi({ title, icon, tone, children }: { title: string; icon: keyof typeof BADGES; tone: string; children: ReactNode }) {
  return <div className="kpi"><h2>{title}</h2><svg className={`icon kpi-${tone}`} viewBox="0 0 24 24" aria-hidden="true"><path d={BADGES[icon]} /></svg>{children}</div>;
}
/** Variação em relação a ontem. Sem base de comparação, não mostra nada. */
function Change({ now, before, neutral }: { now: number; before: number | undefined; neutral?: boolean }) {
  const { t } = useI18n();
  if (!before) return null;
  const percent = Math.round(((now - before) / before) * 100);
  return <p className={neutral ? 'change neutral' : 'change'}><b>{percent > 0 ? '+' : ''}{percent}%</b> {t('fleet.yesterday')}</p>;
}
/** Teto do eixo: primeiro número redondo acima do maior valor. */
const roundUp = (value: number) => {
  const unit = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 4, 5, 8, 10].map((n) => n * unit).find((n) => n >= value)!;
};

export function Dashboard() {
  const { t, tv, day, weekday, longDay, time, number, moneyShort } = useI18n();
  const { notifications, can } = useSession();
  const load = useApi<Sourced<Data>>('/dashboard');
  const demo = isDemo(load.data);
  const unread = notifications.filter((n) => !n.readAt);
  return (
    <>
      <header className="page-head overview"><h1>{t('fleet.title')} <span>| {t('nav.dashboard')}</span></h1>{demo && <DemoTag />}{load.data && <p className="date">{longDay(load.data.data.today)}</p>}</header>
      <Load from={load}>{({ data: d }) => {
        const [miles, milesBefore] = [d.telemetry?.days.at(-1), d.telemetry?.days.at(-2)];
        const week = d.finance?.slice(-7);
        return (
          <div className="dashboard">
            <div className="kpis">
              {d.summary && <Kpi title={t('fleet.active')} icon="car" tone="teal"><strong>{d.summary.rented}</strong><p className="change">{t('fleet.ofVehicles').replace('{n}', String(d.summary.vehicles))}</p></Kpi>}
              {miles && <Kpi title={t('fleet.distance')} icon="road" tone="teal"><strong>{number(miles.miles)} <small>mi</small></strong><Change now={miles.miles} before={milesBefore?.miles} /></Kpi>}
              {miles && <Kpi title={t('fleet.fuel')} icon="fuel" tone="lime"><strong>{number(miles.fuelGallons)} <small>gal</small></strong><Change now={miles.fuelGallons} before={milesBefore?.fuelGallons} neutral /></Kpi>}
              {can('notifications:read') && <Kpi title={t('fleet.alerts')} icon="alert" tone="red"><div className="pair">
                <span><strong>{unread.length}</strong><p className="change warn">{t('fleet.unread')}</p></span><span><strong>{unread.filter((n) => n.severity === 'critical').length}</strong><p className="change bad">{t('fleet.critical')}</p></span></div></Kpi>}
            </div>

            {d.summary && d.utilization && (
              <div className={d.telemetry ? 'row-map' : 'row-single'}>
                <Panel title={t('fleet.activeTitle')} hint={t('fleet.activeHint')} demo={demo}>
                  <p className="big">{d.summary.rented} <small>{t('fleet.activeWord')}</small></p>
                  <GlowLine axis={false} height={150} label={t('fleet.activeTitle')} max={d.summary.vehicles} format={number} points={d.utilization.map((u) => ({ label: day(u.date), value: u.rented }))} />
                  <p className="big second">{d.summary.available} <small>{t('fleet.idle')}</small></p>
                  <p className="muted small">{t('fleet.idleHint')}</p>
                  <i className="meter lime"><i style={{ width: `${(d.summary.available / Math.max(1, d.summary.vehicles)) * 100}%` }} /></i>
                </Panel>
                {d.telemetry && <FleetMap telemetry={d.telemetry} />}
              </div>
            )}

            <div className="row-three">
              {week && <Panel title={t('fleet.revenueWeek')} hint={t('col.total') + ': ' + moneyShort(week.reduce((s, f) => s + f.revenueCents, 0))} demo={demo}>
                <GlowLine height={196} label={t('fleet.revenueWeek')} max={roundUp(Math.max(...week.map((f) => f.revenueCents)) / 100) * 100} format={moneyShort} points={week.map((f) => ({ label: weekday(f.date), value: f.revenueCents }))} /></Panel>}
              {d.utilization && <Panel title={t('fleet.status')} hint={t('fleet.statusHint')} demo={demo}><StatusBars label={t('fleet.status')} days={d.utilization.slice(-6)} /></Panel>}
              {d.occupancy && <Panel title={t('fleet.rings')} hint={t('fleet.ringsHint')} demo={demo}><Rings items={d.occupancy} /></Panel>}
            </div>

            {d.board && d.summary && <Panel title={t('dash.board')} hint={`${t('dash.pickups')}: ${d.summary.pickupsToday}. ${t('dash.returns')}: ${d.summary.returnsToday}. ${t('dash.boardHint')}`} demo={demo}><FleetBoard {...d.board} today={d.today} /></Panel>}
            <div className="split">
              {d.approvals && <Panel title={t('dash.approvals')} demo={d.approvals.some((a) => a.isDemo)}><Approvals items={d.approvals} onDecided={load.reload} /></Panel>}
              {d.tasks && (
                <Panel title={t('dash.tasks')} demo={d.tasks.some((x) => x.isDemo)}>
                  {d.tasks.length === 0 ? <p className="muted">{t('state.empty')}</p> : (
                    <ul className="items">{d.tasks.map((x) => (
                      <li key={x.id} className="task"><h3>{x.title}</h3><Status value={x.status} />
                        <p className="muted">{x.assignee ?? t('dash.unassigned')}. {tv('priority', x.priority)}.{x.dueAt && ` ${t('dash.due')}: ${time(x.dueAt)}`}</p></li>
                    ))}</ul>
                  )}
                </Panel>
              )}
            </div>
          </div>
        );
      }}</Load>
    </>
  );
}
