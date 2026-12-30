import '@fontsource-variable/public-sans';
import type { Me, Notification } from '@fleet/shared';
import { StrictMode, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell.tsx';
import { ErrorNote, Page } from './components/ui.tsx';
import { api, RequestError } from './lib/api.ts';
import { I18nContext, translator, useI18n } from './lib/i18n.ts';
import { setupInstall } from './lib/install.ts';
import { SessionContext, useSession, type Session } from './lib/session.ts';
import { NAV } from './nav.ts';
import { Dashboard } from './pages/Dashboard.tsx';
import { Login } from './pages/Login.tsx';
import { Customers, Finance, Fleet, Investors, Maintenance, Reports, Reservations } from './pages/Operations.tsx';
import { AgentConversation, Agents, AuditLogs, Notifications } from './pages/Platform.tsx';
import { Settings } from './pages/Settings.tsx';
import './styles.css';

const PAGES: Record<string, ReactNode> = {
  '/': <Dashboard />, '/agents': <Agents />, '/fleet': <Fleet />, '/reservations': <Reservations />, '/customers': <Customers />, '/finance': <Finance />, '/investors': <Investors />,
  '/maintenance': <Maintenance />, '/reports': <Reports />, '/notifications': <Notifications />, '/audit-logs': <AuditLogs />, '/settings': <Settings />,
};
const POLL_MS = 20_000;

/** Só melhora a tela: quem protege os dados é o servidor. */
function Guard({ permission, children }: { permission: (typeof NAV)[number]['permission']; children: ReactNode }) {
  return useSession().can(permission) ? children : <ErrorNote error={new RequestError(403, 'forbidden')} />;
}
function Missing() {
  const { t } = useI18n();
  return <Page title={t('state.missing')}><Link to="/">{t('state.home')}</Link></Page>;
}

function App() {
  const [me, setMe] = useState<Me | null>();
  const [failure, setFailure] = useState<RequestError>();
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const refresh = useCallback(async () => {
    try { setMe(await api<Me>('/me')); setFailure(undefined); } catch (e) {
      if (e instanceof RequestError && e.status === 401) setMe(null); else if (e instanceof RequestError) setFailure(e);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const signedOut = () => { setMe(null); setNotifications([]); };
    window.addEventListener('fleet:signed-out', signedOut);
    return () => window.removeEventListener('fleet:signed-out', signedOut);
  }, [refresh]);

  const mayNotify = me?.permissions.includes('notifications:read') ?? false;
  const reloadNotifications = useCallback(async () => {
    try { setNotifications(await api<Notification[]>('/notifications')); } catch { /* a próxima consulta tenta de novo */ }
  }, []);
  useEffect(() => {
    if (!mayNotify) return;
    void reloadNotifications();
    const timer = setInterval(() => { if (!document.hidden) void reloadNotifications(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [mayNotify, reloadNotifications]);

  const locale = me?.user.locale ?? 'pt-BR';
  const i18n = useMemo(() => translator(locale), [locale]);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const session = useMemo<Session | null>(() => me ? {
    me, can: (p) => me.permissions.includes(p), refresh, notifications, reloadNotifications,
    signOut: async () => { await api('/auth/logout', { method: 'POST', body: {} }).then(() => window.dispatchEvent(new Event('fleet:signed-out')), () => refresh()); },
  } : null, [me, notifications, refresh, reloadNotifications]);

  return (
    <I18nContext value={i18n}>
      {failure && !me ? <main className="login"><ErrorNote error={failure} onRetry={() => void refresh()} /></main>
        : me === undefined ? <p className="muted pad" role="status">{i18n.t('state.loading')}</p>
          : !session ? <Login onSignedIn={refresh} /> : (
            <SessionContext value={session}>
              <BrowserRouter><Routes><Route element={<Shell />}>
                {NAV.map((n) => <Route key={n.path} path={n.path} element={<Guard permission={n.permission}>{PAGES[n.path]}</Guard>} />)}
                <Route path="/agents/:id" element={<Guard permission="agents:converse"><AgentConversation /></Guard>} />
                <Route path="*" element={<Missing />} />
              </Route></Routes></BrowserRouter>
            </SessionContext>
          )}
    </I18nContext>
  );
}

setupInstall();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
