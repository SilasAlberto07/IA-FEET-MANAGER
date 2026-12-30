import { ALL_PERMISSIONS, PERMISSIONS, type Agent, type AuditEntry, type Conversation, type Settings as SettingsData } from '@fleet/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DataTable, DemoTag, ErrorNote, Load, Page, Panel, Status } from '../components/ui.tsx';
import { api, RequestError, useApi } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';
import { useSession } from '../lib/session.ts';

export function Agents() {
  const { t } = useI18n();
  const { can } = useSession();
  const load = useApi<Agent[]>('/agents');
  return (
    <Page title={t('nav.agents')}><Load from={load}>{(agents) => (
      <div className="stack">
        {agents.map((a) => (
          <section className="panel agent" key={a.id}>
            <span className="avatar big">{a.name.slice(0, 1)}</span>
            <div><h2>{a.name}</h2><p>{a.title}</p><p className="muted">{a.description}</p></div>
            <Status value={a.status} prefix={a.status === 'active' ? 'agent' : 'status'} />
            {can('agents:converse') && <Link className="button primary" to={`/agents/${a.id}`}>{t('agents.open')}</Link>}
          </section>
        ))}
        <section className="panel tbd"><h2>{t('agents.others')}</h2><p>{t('agents.othersHint')}</p></section>
      </div>
    )}</Load></Page>
  );
}

export function AgentConversation() {
  const { t, time } = useI18n();
  const { id } = useParams();
  const load = useApi<Conversation>(`/agents/${id}/conversation`);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError>();
  const log = useRef<HTMLDivElement>(null);
  const count = load.data?.messages.length;
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [count]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/agents/${id}/conversation`, { method: 'POST', body: { body: text } });
      setText(''); // só limpa depois de salvo, para não perder o texto
      await load.reload();
    } catch (e) { if (e instanceof RequestError) setError(e); }
    setBusy(false);
  }
  return (
    <Load from={load}>{(c) => (
      <Page title={c.agent.name} action={<Link to="/agents">{t('chat.back')}</Link>}>
        <section className="panel chat">
          {!c.repliesEnabled && <p className="note">{t('chat.offline')}</p>}
          <div className="chat-log" ref={log} role="log" tabIndex={0} aria-label={c.agent.name}>
            {c.messages.length === 0 && <p className="muted">{t('chat.empty')}</p>}
            {c.messages.map((m) => <div key={m.id} className={`message from-${m.sender}`}><p>{m.body}</p><small>{m.sender === 'user' ? t('chat.you') : c.agent.name}, {time(m.createdAt)}</small></div>)}
          </div>
          {error && <ErrorNote error={error} />}
          <form onSubmit={send}>
            <textarea aria-label={t('chat.label')} placeholder={t('chat.label')} value={text} maxLength={4000} rows={2} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } }} />
            <button className="button primary" disabled={busy || !text.trim()}>{t('chat.send')}</button>
          </form>
        </section>
      </Page>
    )}</Load>
  );
}

export function Notifications() {
  const { t, time } = useI18n();
  const { notifications, reloadNotifications } = useSession();
  const [error, setError] = useState<RequestError>();
  async function read(id?: string) {
    setError(undefined);
    try { await api('/notifications/read', { method: 'POST', body: { id } }); await reloadNotifications(); } catch (e) { if (e instanceof RequestError) setError(e); }
  }
  const unread = notifications.some((n) => !n.readAt);
  return (
    <Page title={t('nav.notifications')} action={unread && <button className="button" onClick={() => void read()}>{t('notif.readAll')}</button>}>
      {error && <ErrorNote error={error} />}
      <section className="panel">
        {notifications.length === 0 ? <p className="muted">{t('notif.empty')}</p> : (
          <ul className="items">{notifications.map((n) => (
            <li key={n.id} className={n.readAt ? 'notice' : 'notice is-new'}>
              <div className="notice-head"><Status value={n.severity} prefix="severity" />{!n.readAt && <b>{t('notif.new')}</b>}{n.isDemo && <DemoTag />}</div>
              <h3>{n.title}</h3><p>{n.body}</p><p className="muted">{time(n.createdAt)}</p>
              {!n.readAt && <button className="button" aria-label={`${t('notif.read')}: ${n.title}`} onClick={() => void read(n.id)}>{t('notif.read')}</button>}
            </li>
          ))}</ul>
        )}
      </section>
    </Page>
  );
}

export function AuditLogs() {
  const { t, tv, time } = useI18n();
  const load = useApi<AuditEntry[]>('/audit-logs');
  return (
    <Page title={t('nav.audit')}><p className="muted lead">{t('audit.hint')}</p>
      <Load from={load}>{(rows) => <div className="panel flush"><DataTable label={t('nav.audit')} rows={rows} columns={[
        { title: 'col.action', main: true, cell: (r) => tv('action', r.action) }, { title: 'col.actor', cell: (r) => r.actorName ?? (r.actorType === 'system' ? t('actor.system') : t('actor.unknown')) },
        { title: 'col.when', cell: (r) => time(r.createdAt) }, { title: 'col.entity', cell: (r) => (r.entityType ? <span title={r.entityId ?? ''}>{r.entityType} {r.entityId?.slice(0, 8)}</span> : '–') },
      ]} /></div>}</Load>
    </Page>
  );
}

export function Settings() {
  const { t, locale } = useI18n();
  const load = useApi<SettingsData>('/settings');
  return (
    <Page title={t('nav.settings')}><p className="muted lead">{t('settings.readonly')}</p><Load from={load}>{(s) => (
      <div className="stack">
        <Panel title={t('settings.company')}><dl className="lines">
          <div><dt>{t('col.name')}</dt><dd>{s.organization.name}</dd></div>
          <div><dt>{t('settings.timezone')}</dt><dd>{s.organization.timezone ?? t('settings.tzTbd')}</dd></div>
          <div><dt>{t('settings.currency')}</dt><dd>{s.organization.currency}</dd></div>
          <div><dt>{t('settings.environment')}</dt><dd>{s.environment}</dd></div>
          <div><dt>{t('settings.integration')}</dt><dd>{s.integration.status === 'demo' ? t('settings.demo') : t('settings.none')}</dd></div>
        </dl></Panel>
        <Panel title={t('settings.members')} className="flush"><DataTable label={t('settings.members')} rows={s.members.map((m) => ({ ...m, id: m.email }))} columns={[
          { title: 'col.name', main: true, cell: (m) => m.name }, { title: 'col.email', cell: (m) => m.email }, { title: 'col.role', cell: (m) => m.role },
        ]} /></Panel>
        <Panel title={t('settings.roles')} hint={t('settings.rolesHint')}>
          <table className="matrix"><thead><tr><th>{t('settings.permission')}</th>{s.roles.map((r) => <th key={r.name}>{r.name}</th>)}</tr></thead>
            <tbody>{ALL_PERMISSIONS.map((p) => <tr key={p}><th scope="row">{locale === 'en-US' ? p : PERMISSIONS[p]}</th>{s.roles.map((r) => {
              const yes = r.permissions.includes(p);
              return <td key={r.name}><span role="img" aria-label={yes ? t('settings.yes') : t('settings.no')} className={yes ? 'yes' : 'no'}>{yes ? '✓' : '–'}</span></td>;
            })}</tr>)}</tbody></table>
        </Panel>
      </div>
    )}</Load></Page>
  );
}
