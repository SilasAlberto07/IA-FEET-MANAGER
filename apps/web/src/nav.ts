import type { Permission } from '@fleet/shared';
import type { Key } from './lib/i18n.ts';

export interface NavItem { path: string; label: Key; permission: Permission; icon: string }

/** Ícones: traços de 24x24 desenhados para este projeto. */
export const NAV: NavItem[] = [
  { path: '/', label: 'nav.dashboard', permission: 'dashboard:read', icon: 'M4 5h9M4 12h16M4 19h12' },
  { path: '/agents', label: 'nav.agents', permission: 'agents:read', icon: 'M4 5h16v11H10l-4 4v-4H4zM9 10.500h.01M15 10.500h.01' },
  { path: '/fleet', label: 'nav.fleet', permission: 'fleet:read', icon: 'M3 16v-4l3-1 2-5h8l2 5 3 1v4zM7 16v2M17 16v2M6 11h12' },
  { path: '/reservations', label: 'nav.reservations', permission: 'reservations:read', icon: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' },
  { path: '/customers', label: 'nav.customers', permission: 'customers:read', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 4-5 8-5s7 1 8 5' },
  { path: '/finance', label: 'nav.finance', permission: 'finance:read', icon: 'M4 20V10M10 20V4M16 20v-7M21 20H3' },
  { path: '/investors', label: 'nav.investors', permission: 'investors:read', icon: 'M4 18l5-6 4 3 7-9M15 6h5v5M4 21h16' },
  { path: '/maintenance', label: 'nav.maintenance', permission: 'maintenance:read', icon: 'M20 6a5 5 0 0 1-7 6l-7 8-3-3 8-7a5 5 0 0 1 6-7l-3 3 3 3z' },
  { path: '/reports', label: 'nav.reports', permission: 'reports:read', icon: 'M6 3h9l4 4v14H6zM9 12h7M9 16h7' },
  { path: '/notifications', label: 'nav.notifications', permission: 'notifications:read', icon: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4' },
  { path: '/audit-logs', label: 'nav.audit', permission: 'audit:read', icon: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5' },
  { path: '/settings', label: 'nav.settings', permission: 'settings:read', icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5' },
];
