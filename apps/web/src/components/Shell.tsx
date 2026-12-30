import type { Locale, Sourced, Vehicle } from '@fleet/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api, useApi } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.ts';
import { install, useInstall } from '../lib/install.ts';
import { useSession } from '../lib/session.ts';
import { NAV, type NavItem } from '../nav.ts';
import { DemoTag, ErrorBoundary } from './ui.tsx';

export const Icon = ({ d }: { d: string }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const CAR = NAV.find((n) => n.path === '/fleet')!.icon;
const BELL = NAV.find((n) => n.path === '/notifications')!.icon;

function Links({ items, unread, short }: { items: NavItem[]; unread: number; short?: boolean }) {
  const { t } = useI18n();
  return items.map((n) => (
    <NavLink key={n.path} to={n.path} end={n.path === '/'}>
      <Icon d={n.icon} /><span>{t(short && n.path === '/agents' ? 'nav.agentsShort' : n.label)}</span>
      {n.path === '/notifications' && unread > 0 && <b className="count">{unread}</b>}
    </NavLink>
  ));
}

function VehicleList() {
  const { t, tv } = useI18n();
  const { data } = useApi<Sourced<Vehicle[]>>('/fleet', 60_000);
  if (!data) return null;
  return (
    <section className="side-fleet" aria-label={t('fleet.fleetList')}>
      <h2>{t('fleet.fleetList')} <Link to="/fleet">{t('fleet.seeAll')}</Link></h2>
      <ul>{data.data.slice(0, 5).map((v) => (
        <li key={v.id} className={`is-${v.status}`}><span className="side-icon"><Icon d={CAR} /></span><span><b>{v.plate}</b><small>{v.model} {v.category}</small></span><em>{tv('status', v.status)}</em></li>
      ))}</ul>
    </section>
  );
}

function InstallOption() {
  const { t } = useI18n();
  const state = useInstall();
  if (state === 'installed') return null;
  if (state === 'ready') return <button className="button primary" onClick={() => void install()}>{t('install.action')}</button>;
  return <p className="muted small">{t(state === 'ios' ? 'install.ios' : 'install.manual')}</p>;
}

function AccountMenu() {
  const { t, locale } = useI18n();
  const { me, refresh, signOut } = useSession();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (!menu.current?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu.current.contains(e.target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, []);
  const change = async (value: Locale) => { await api('/me', { method: 'PATCH', body: { locale: value } }).then(refresh).catch(() => {}); };
  return (
    <details className="account" ref={menu}>
      <summary aria-label={`${t('account.menu')}: ${me.user.name}`}><span className="avatar">{me.user.name.slice(0, 1)}</span><span className="account-name">{me.user.name}</span></summary>
      <div className="account-menu">
        <p><b>{me.user.name}</b><br />{me.user.email && <>{me.user.email}<br /></>}<span className="muted">{me.role}, {me.organization.name}</span></p>
        <label>{t('account.language')}
          <select value={locale} onChange={(e) => void change(e.target.value as Locale)}><option value="pt-BR">Português</option><option value="en-US">English</option></select>
        </label>
        <InstallOption />
        {!me.viaDevice && <button className="button" onClick={() => void signOut()}>{t('account.logout')}</button>}
      </div>
    </details>
  );
}

export function Shell() {
  const { t } = useI18n();
  const { me, can, notifications } = useSession();
  const { pathname } = useLocation();
  const drawer = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => can(n.permission));
  const unread = notifications.filter((n) => !n.readAt).length;
  const primary = items.slice(0, 4);
  useEffect(() => { drawer.current?.close(); window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="shell">
      <a className="skip" href="#content">{t('nav.skip')}</a>
      <aside className="sidebar">
        <div className="brand"><img src="/icon.svg" alt="" width="30" height="30" />AI Fleet Manager</div>
        <nav aria-label={t('nav.main')}><Links items={items} unread={unread} /></nav>
        {can('fleet:read') && <VehicleList />}
      </aside>
      <div className="column">
        <header className="topbar">
          <span className="org">{me.organization.name}</span>
          {can('notifications:read') && (
            <NavLink to="/notifications" className="bell" aria-label={`${t('nav.notifications')}: ${unread} ${t('notif.unread')}`}><Icon d={BELL} />{unread > 0 && <b className="count">{unread}</b>}</NavLink>
          )}
          <AccountMenu />
        </header>
        <div className={me.source === 'demo' ? 'mode' : 'mode mode-live'}>{me.source === 'demo' ? <><DemoTag /><span>{t('demo.banner')}</span></> : t('live.banner')}</div>
        <main id="content" tabIndex={-1}><ErrorBoundary key={pathname}><Outlet /></ErrorBoundary></main>
      </div>
      <nav className="tabbar" aria-label={t('nav.main')}>
        <Links items={primary} unread={unread} short />
        <button aria-haspopup="dialog" aria-expanded={open} onClick={() => { drawer.current?.showModal(); setOpen(true); }}><Icon d="M5 6h14M5 12h14M5 18h14" /><span>{t('nav.more')}</span></button>
      </nav>
      <dialog className="drawer" ref={drawer} aria-label={t('nav.main')} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="drawer-body"><button className="drawer-close" onClick={() => drawer.current?.close()}>{t('nav.close')}</button><nav><Links items={items} unread={unread} /></nav></div>
      </dialog>
    </div>
  );
}
