import type { Agent, Approval, Dashboard as Data, Sourced, Task } from '@fleet/shared';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FleetBoard } from '../components/FleetBoard.tsx';
import { FleetMap } from '../components/FleetMap.tsx';
import { GlowLine, Rings, StatusBars } from '../components/charts.tsx';
import { DemoTag, ErrorNote, isDemo, Load, NotConnected, Panel, Status } from '../components/ui.tsx';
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

const FIRST_TASKS = 6;

/** O que a vigilância encontrou, com o agente responsável. O botão resolve só na locadora simulada. */
function Watch({ tasks, lastCheckAt, onChange }: { tasks: Task[]; lastCheckAt: string | null; onChange: () => Promise<void> }) {
  const { t, time } = useI18n();
  const { can, reloadNotifications } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError>();
  const [all, setAll] = useState(false);
  async function run(path: string) {
    setBusy(true); setError(undefined);
    try { await api(path, { method: 'POST', body: {} }); } catch (e) { if (e instanceof RequestError) setError(e); }
    await Promise.all([onChange(), reloadNotifications()]);
    setBusy(false);
  }
  return (
    <>
      {error && <ErrorNote error={error} />}
      {tasks.length === 0 ? <p className="muted">{t('watch.none')}</p> : (
        <ul className="items watch">{(all ? tasks : tasks.slice(0, FIRST_TASKS)).map((x) => (
          <li key={x.id}>
            {x.finding ? <Status value={x.finding.severity} prefix="severity" /> : <Status value={x.status} />}
            <div><h3>{x.title}</h3>{x.finding && <p>{x.finding.detail}</p>}<p className="muted small">{t('watch.owner')}: {x.assignee ?? t('dash.unassigned')}. {time(x.createdAt)}</p></div>
            {x.finding?.canSimulateFix && can('simulation:run') && <button className="button" disabled={busy} aria-label={`${t('watch.fix')}: ${x.title}`} onClick={() => void run(`/findings/${x.finding!.id}/simulate-fix`)}>{t('watch.fix')}</button>}
          </li>
        ))}</ul>
      )}
      {tasks.length > FIRST_TASKS && <button className="button more" onClick={() => setAll(!all)}>{all ? t('watch.less') : `${t('watch.more')} (${tasks.length - FIRST_TASKS})`}</button>}
      {lastCheckAt && <p className="muted small">{t('watch.last')}: {time(lastCheckAt)}</p>}
    </>
  );
}

/** Cada agente e o que está na fila dele. Ninguém aparece como ativo antes de estar pronto. */
function Team() {
  const { t, tv } = useI18n();
  const { data } = useApi<Agent[]>('/agents', 15_000);
  if (!data) return null;
  return (
    <ul className="team">{data.map((a) => (
      <li key={a.id}><span className="avatar">{a.name.slice(0, 1)}</span><div><b>{a.name}</b><small>{tv('dept', a.department)}</small></div>
        <span className={a.openTasks ? 'queue' : 'muted small'}>{a.openTasks ? `${a.openTasks} ${t('boss.queue')}` : t('boss.idle')}</span><Status value={a.status} prefix="agent" /></li>
    ))}</ul>
  );
}

const BADGES = {
  car: 'M3 16v-4l3-1 2-5h8l2 5 3 1v4zM7 16v2M17 16v2M6 11h12', money: 'M12 3v18M16 7c-1-1.500-7-2-7 1.500S16 11 16 14.500 9 18 8 16',
  payout: 'M4 18l5-6 4 3 7-9M15 6h5v5', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
};
function Kpi({ title, icon, tone, children }: { title: string; icon: keyof typeof BADGES; tone: string; children: ReactNode }) {
  return <div className="kpi"><h2>{title}</h2><svg className={`icon kpi-${tone}`} viewBox="0 0 24 24" aria-hidden="true"><path d={BADGES[icon]} /></svg>{children}</div>;
}
/** Teto do eixo: primeiro número redondo acima do maior valor. */
const roundUp = (value: number) => {
  const unit = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 4, 5, 8, 10].map((n) => n * unit).find((n) => n >= value)!;
};

export function Dashboard() {
  const { t, day, weekday, longDay, number, moneyShort } = useI18n();
  const { notifications, can } = useSession();
  const load = useApi<Sourced<Data>>('/dashboard', 15_000);
  const demo = isDemo(load.data);
  const unread = notifications.filter((n) => !n.readAt);
  return (
    <>
      <header className="page-head overview"><h1>{t('fleet.title')} <span>| {t('nav.dashboard')}</span></h1>{demo && <DemoTag />}{load.data && <p className="date">{longDay(load.data.data.today)}</p>}</header>
      <Load from={load}>{({ data: d }) => {
        const week = d.finance?.slice(-7);
        return (
          <div className="dashboard">
            {d.connected && <div className="kpis">
              {d.summary && <Kpi title={t('fleet.active')} icon="car" tone="teal"><strong>{d.summary.rented}</strong><p className="change">{t('fleet.ofVehicles').replace('{n}', String(d.summary.vehicles))}</p></Kpi>}
              {d.overdue && <Kpi title={t('boss.overdue')} icon="money" tone="red"><strong>{moneyShort(d.overdue.cents)}</strong><p className={d.overdue.rentals ? 'change bad' : 'change'}>{t('boss.drivers')}: {d.overdue.rentals}</p></Kpi>}
              {d.payouts && <Kpi title={t('boss.payouts')} icon="payout" tone="lime"><strong>{moneyShort(d.payouts.cents)}</strong><p className="change">{t('boss.payoutsHint')}: {d.payouts.pending}</p></Kpi>}
              {can('notifications:read') && <Kpi title={t('fleet.alerts')} icon="alert" tone="red"><div className="pair">
                <span><strong>{unread.length}</strong><p className="change warn">{t('fleet.unread')}</p></span><span><strong>{unread.filter((n) => n.severity === 'critical').length}</strong><p className="change bad">{t('fleet.critical')}</p></span></div></Kpi>}
            </div>}
            {!d.connected && <NotConnected />}

            {(d.approvals || can('agents:read')) && <div className="split">
              {d.approvals && <Panel title={t('boss.need')} demo={d.approvals.some((a) => a.isDemo)}><Approvals items={d.approvals} onDecided={load.reload} /></Panel>}
              {can('agents:read') && <Panel title={t('boss.team')} hint={t('boss.teamHint')}><Team /><Link to="/agents">{t('nav.agents')}</Link></Panel>}
            </div>}
            {d.connected && d.tasks && <Panel title={t('boss.now')} hint={t('watch.hint')} demo={demo}><Watch tasks={d.tasks} lastCheckAt={d.lastCheckAt} onChange={load.reload} /></Panel>}
            {d.telemetry && <FleetMap telemetry={d.telemetry} vehicles={d.board?.vehicles ?? []} />}

            {d.board && d.summary && d.utilization && <details className="panel fold"><summary>{t('boss.more')}</summary>
              <div className="stack">
                <div className="row-three">
                  <Panel title={t('fleet.activeTitle')} hint={t('fleet.activeHint')} demo={demo}>
                    <GlowLine height={196} label={t('fleet.activeTitle')} max={d.summary.vehicles} format={(n) => number(Math.round(n))} points={d.utilization.map((u) => ({ label: day(u.date), value: u.rented }))} /></Panel>
                  {week && <Panel title={t('fleet.revenueWeek')} hint={t('col.total') + ': ' + moneyShort(week.reduce((s, f) => s + f.revenueCents, 0))} demo={demo}>
                    <GlowLine height={196} label={t('fleet.revenueWeek')} max={roundUp(Math.max(...week.map((f) => f.revenueCents)) / 100) * 100} format={moneyShort} points={week.map((f) => ({ label: weekday(f.date), value: f.revenueCents }))} /></Panel>}
                  <Panel title={t('fleet.status')} hint={t('fleet.statusHint')} demo={demo}><StatusBars label={t('fleet.status')} days={d.utilization.slice(-6)} /></Panel>
                  {d.occupancy && <Panel title={t('fleet.rings')} hint={t('fleet.ringsHint')} demo={demo}><Rings items={d.occupancy} /></Panel>}
                </div>
                <Panel title={t('dash.board')} hint={t('dash.boardHint')} demo={demo}><FleetBoard {...d.board} today={d.today} /></Panel>
              </div>
            </details>}
          </div>
        );
      }}</Load>
    </>
  );
}
