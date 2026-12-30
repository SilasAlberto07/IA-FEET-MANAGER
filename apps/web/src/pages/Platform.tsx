import { AGENT_PERMISSIONS, GENERAL_MANAGER, type Agent, type AuditEntry, type Conversation } from '@fleet/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DataTable, DemoTag, ErrorNote, Load, Page, Status } from '../components/ui.tsx';
import { api, RequestError, useApi } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';
import { useSession } from '../lib/session.ts';

const READINESS = ['instructions', 'permissions', 'tools', 'functionality', 'tests'] as const;

function AgentCard({ agent: a }: { agent: Agent }) {
  const { t, tv, locale } = useI18n();
  const { can } = useSession();
  return (
    <article className="panel agent-card" aria-label={a.name}>
      <header>
        <span className="avatar big">{a.name.slice(0, 1)}</span>
        <div><h3>{a.name}</h3><p>{tv('title', a.title)}</p></div>
        <Status value={a.status} prefix="agent" />
      </header>
      <dl className="lines">
        <div><dt>{t('agents.department')}</dt><dd>{tv('dept', a.department)}</dd></div>
        <div><dt>{t('agents.reportsTo')}</dt><dd>{a.reportsTo ?? 'Silas'}</dd></div>
        {a.openTasks > 0 && <div><dt>{t('agents.tasks')}</dt><dd>{a.openTasks}, {t('agents.tasksHint')}</dd></div>}
      </dl>
      <details>
        <summary>{t('agents.details')}</summary>
        <h4>{t('agents.responsibilities')}</h4>
        <ul className="bullets">{a.responsibilities[locale].map((r) => <li key={r}>{r}</li>)}</ul>
        <h4>{t('agents.permissions')}</h4><p className="muted small">{t('agents.permissionsHint')}</p>
        <ul className="bullets">{a.permissions.map((p) => <li key={p.key}>{AGENT_PERMISSIONS[p.key][locale]}<span className={`needs is-${p.mode}`}>{t(p.mode === 'auto' && AGENT_PERMISSIONS[p.key].approval === 'no' ? 'mode.allowed' : `mode.${p.mode}`)}</span></li>)}</ul>
        <h4>{t('agents.readiness')}</h4>
        <ul className="steps">{READINESS.map((r) => <li key={r} className={a.readiness[r] ? 'is-done' : ''}><span>{t(`ready.${r}`)}</span><em>{t(a.readiness[r] ? 'agents.done' : 'agents.pending')}</em></li>)}</ul>
      </details>
      {a.key === GENERAL_MANAGER && can('agents:converse') && <Link className="button" to={`/agents/${a.id}`}>{t('agents.conversation')}</Link>}
    </article>
  );
}

export function Agents() {
  const { t } = useI18n();
  const load = useApi<Agent[]>('/agents');
  return (
    <Page title={t('nav.agents')}><Load from={load}>{(agents) => {
      const group = (title: string, list: Agent[]) => <section><h2 className="group">{title}</h2><div className="agent-grid">{list.map((a) => <AgentCard key={a.id} agent={a} />)}</div></section>;
      return (
        <div className="stack">
          <div className="note"><p><b>{agents.filter((a) => a.status === 'active').length}/{agents.length} {t('agents.operating')}.</b> {t('agents.intro')}</p></div>
          {group(t('agents.direction'), agents.filter((a) => a.reportsTo === null))}
          {group(t('agents.team'), agents.filter((a) => a.reportsTo !== null))}
          <p className="muted small">{t('agents.proposal')}</p>
        </div>
      );
    }}</Load></Page>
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
      <Page title={c.agent.name} action={<><Status value={c.agent.status} prefix="agent" /> <Link to="/agents">{t('chat.back')}</Link></>}>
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
