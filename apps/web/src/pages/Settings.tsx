import { AGENT_PERMISSIONS, modesFor, SIMULATION_EVENTS, type Agent, type AgentMode, type AgentPermission, type Settings as SettingsData } from '@fleet/shared';
import { useState, type FormEvent } from 'react';
import { ErrorNote, Load, Page, Panel } from '../components/ui.tsx';
import { api, RequestError, useApi } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';
import { useSession } from '../lib/session.ts';

/** Guarda "ocupado", erro e aviso de uma ação, para todos os formulários agirem igual. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError>();
  async function run<T>(work: () => Promise<T>): Promise<T | undefined> {
    setBusy(true); setError(undefined);
    try { return await work(); } catch (e) { if (e instanceof RequestError) setError(e); } finally { setBusy(false); }
  }
  return { busy, error, run };
}

function DataSourcePanel({ settings, onChange }: { settings: SettingsData; onChange: () => Promise<void> }) {
  const { t } = useI18n();
  const { can, refresh, reloadNotifications } = useSession();
  const { busy, error, run } = useAction();
  const [event, setEvent] = useState<string>(SIMULATION_EVENTS[0]);
  const [created, setCreated] = useState(false);
  const on = settings.integration.status === 'demo';
  const toggle = () => run(async () => { await api('/settings/demo', { method: 'POST', body: { enabled: !on } }); setCreated(false); await Promise.all([onChange(), refresh(), reloadNotifications()]); });
  const simulate = () => run(async () => { setCreated(false); await api('/simulation/events', { method: 'POST', body: { event } }); setCreated(true); await reloadNotifications(); });
  return (
    <Panel title={t('source.title')}>
      {error && <ErrorNote error={error} />}
      <div className="setting"><div><h3>{t('source.company')}</h3><p className="muted">{t('source.companyHint')}</p></div><span className="status tone-quiet">{t('source.off')}</span></div>
      <div className="setting"><div><h3>{t('source.demo')}</h3><p className="muted">{t(on ? 'source.demoOn' : 'source.demoOff')}</p></div>
        {can('settings:manage') ? <button className={on ? 'button' : 'button primary'} disabled={busy} onClick={() => void toggle()}>{t(on ? 'source.turnOff' : 'source.turnOn')}</button> : <span className="status tone-quiet">{t(on ? 'source.on' : 'source.off')}</span>}</div>
      {on && can('simulation:run') && <div className="setting"><div><h3>{t('sim.title')}</h3><p className="muted">{t('sim.hint')}</p><p role="status">{created && t('sim.done')}</p></div>
        <div className="inline"><select aria-label={t('sim.choose')} value={event} onChange={(e) => setEvent(e.target.value)}>{SIMULATION_EVENTS.map((e) => <option key={e} value={e}>{t(`event.${e}`)}</option>)}</select>
          <button className="button" disabled={busy} onClick={() => void simulate()}>{t('sim.run')}</button></div></div>}
    </Panel>
  );
}

function AccountPanel() {
  const { t } = useI18n();
  const { me, refresh } = useSession();
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setDone(false);
    void run(async () => { await api('/me/account', { method: 'PATCH', body: Object.fromEntries(new FormData(form)) }); form.reset(); setDone(true); await refresh(); });
  };
  return (
    <Panel title={t('me.title')} hint={t('me.hint')}>
      {error && <ErrorNote error={error} />}
      <form className="form" onSubmit={save} key={`${me.user.name}|${me.user.email}`}>
        <label>{t('col.name')}<input name="name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={me.user.name} /></label>
        <label>{t('login.email')}<input name="email" type="email" required maxLength={254} autoComplete="username" defaultValue={me.user.email ?? ''} /></label>
        <label>{t('me.next')}<input name="next" type="password" autoComplete="new-password" minLength={12} maxLength={200} /></label>
        <label>{t('me.current')}<input name="current" type="password" required autoComplete="current-password" maxLength={200} /></label>
        <button className="button primary" disabled={busy}>{t('me.save')}</button>
      </form>
      <p role="status">{done && t('me.done')}</p>
    </Panel>
  );
}

function OwnerPanel({ settings, onChange }: { settings: SettingsData; onChange: () => Promise<void> }) {
  const { t, time } = useI18n();
  const { me, refresh } = useSession();
  const { busy, error, run } = useAction();
  const [name, setName] = useState(settings.owner.name ?? '');
  const [code, setCode] = useState<{ code: string; minutes: number }>();
  const [confirm, setConfirm] = useState(false);
  const body = { name: name.trim() };
  const ready = body.name.length >= 2;
  return (
    <Panel title={t('owner.title')} hint={t('owner.hint')}>
      {error && <ErrorNote error={error} />}
      <div className="form"><label>{t('owner.name')}<input value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label></div>
      <div className="setting"><div><h3>{t('owner.codeTitle')}</h3><p className="muted">{t('owner.codeHint')}</p></div>
        <button className="button primary" disabled={busy || !ready} onClick={() => void run(async () => { setCode(undefined); setCode(await api('/owner/code', { method: 'POST', body })); await onChange(); })}>{t('owner.code')}</button></div>
      {code && <div className="note" role="status"><p className="code">{code.code}</p><p>{t('owner.codeSteps')} {code.minutes} min.</p></div>}
      {!me.viaDevice && <div className="setting"><div><h3>{t('owner.hereTitle')}</h3><p className="muted">{t(confirm ? 'owner.hereConfirm' : 'owner.hereHint')}</p></div>
        {confirm ? <div className="inline"><button className="button primary" disabled={busy} onClick={() => void run(async () => { await api('/owner/this-device', { method: 'POST', body }); await refresh(); setConfirm(false); await onChange(); })}>{t('owner.hereYes')}</button><button className="button" onClick={() => setConfirm(false)}>{t('owner.cancel')}</button></div>
          : <button className="button" disabled={busy || !ready} onClick={() => setConfirm(true)}>{t('owner.here')}</button>}</div>}
      <h3>{t('owner.devices')}</h3>
      {settings.owner.devices.length === 0 ? <p className="muted">{t('owner.none')}</p> : <ul className="items">{settings.owner.devices.map((d) => (
        <li key={d.id} className="person"><div><h3>{d.name}{d.current && ` (${t('owner.current')})`}</h3><p className="muted">{t('owner.lastUse')} {time(d.lastUsedAt)}</p></div>
          <button className="button" disabled={busy} aria-label={`${t('owner.remove')}: ${d.name}`} onClick={() => void run(async () => { await api(`/owner/devices/${d.id}`, { method: 'DELETE' }); await (d.current ? refresh() : onChange()); })}>{t('owner.remove')}</button></li>
      ))}</ul>}
    </Panel>
  );
}

function PermissionsPanel() {
  const { t, tv, locale } = useI18n();
  const load = useApi<Agent[]>('/agents');
  const { busy, error, run } = useAction();
  const label = (key: AgentPermission, mode: AgentMode) => t(mode === 'auto' && AGENT_PERMISSIONS[key].approval === 'no' ? 'mode.allowed' : `mode.${mode}`);
  return (
    <Panel title={t('perm.title')} hint={t('perm.hint')}>
      {error && <ErrorNote error={error} />}
      <Load from={load}>{(agents) => <div>{agents.map((a) => (
        <details key={a.id} className="fold agent-perms"><summary><b>{a.name}</b> <span className="muted">{tv('title', a.title)}</span></summary>
          <ul className="perms">{a.permissions.map(({ key, mode }) => (
            <li key={key}><label><span>{AGENT_PERMISSIONS[key][locale]}{AGENT_PERMISSIONS[key].approval === 'always' && <small className="muted">{t('perm.locked')}</small>}</span>
              <select value={mode} disabled={busy} className={`is-${mode}`} onChange={(e) => void run(async () => { await api(`/agents/${a.id}/permissions`, { method: 'POST', body: { key, mode: e.target.value } }); await load.reload(); })}>
                {modesFor(key).map((m) => <option key={m} value={m}>{label(key, m)}</option>)}
              </select></label></li>
          ))}</ul></details>
      ))}</div>}</Load>
    </Panel>
  );
}

export function Settings() {
  const { t } = useI18n();
  const { can, me } = useSession();
  const load = useApi<SettingsData>('/settings');
  return (
    <Page title={t('nav.settings')}><Load from={load}>{(s) => (
      <div className="stack">
        <DataSourcePanel settings={s} onChange={load.reload} />
        {can('users:manage') && <OwnerPanel settings={s} onChange={load.reload} />}
        {can('settings:manage') && <PermissionsPanel />}
        {!me.viaDevice && <AccountPanel />}
        <Panel title={t('settings.company')}><dl className="lines">
          <div><dt>{t('col.name')}</dt><dd>{s.organization.name}</dd></div>
          <div><dt>{t('settings.timezone')}</dt><dd>{s.organization.timezone ?? t('settings.tzTbd')}</dd></div>
          <div><dt>{t('settings.currency')}</dt><dd>{s.organization.currency}</dd></div>
          <div><dt>{t('settings.environment')}</dt><dd>{s.environment}</dd></div>
        </dl></Panel>
      </div>
    )}</Load></Page>
  );
}
