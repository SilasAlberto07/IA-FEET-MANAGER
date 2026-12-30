/** Lista única de permissões. O banco recebe esta lista no bootstrap; o servidor é quem as aplica. */
export const PERMISSIONS = {
  'dashboard:read': 'Ver o painel',
  'agents:read': 'Ver agentes de IA',
  'agents:converse': 'Conversar com agentes',
  'fleet:read': 'Ver frota',
  'reservations:read': 'Ver reservas',
  'customers:read': 'Ver clientes e dados pessoais',
  'finance:read': 'Ver financeiro',
  'investors:read': 'Ver investidores e repasses',
  'maintenance:read': 'Ver manutenção',
  'reports:read': 'Ver relatórios',
  'notifications:read': 'Ver as próprias notificações',
  'tasks:read': 'Ver tarefas',
  'approvals:read': 'Ver pedidos de aprovação',
  'approvals:decide': 'Aprovar ou recusar pedidos',
  'simulation:run': 'Simular problemas e soluções',
  'audit:read': 'Ver registros de auditoria',
  'settings:read': 'Ver configurações, usuários e papéis',
  'settings:manage': 'Ligar e desligar a demonstração',
  'users:manage': 'Ativar os aparelhos do dono',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export type RoleKey = 'company_owner' | 'director' | 'manager' | 'viewer';
const LEADERS_ONLY: Permission[] = ['approvals:decide', 'simulation:run', 'settings:manage', 'users:manage'];

/** Proposta inicial. Os papéis reais da empresa estão TBD (ver docs/SECURITY.md). */
export const DEFAULT_ROLES: Record<RoleKey, { name: string; permissions: Permission[] }> = {
  director: { name: 'Diretor', permissions: ALL_PERMISSIONS },
  company_owner: { name: 'Dono da empresa', permissions: ALL_PERMISSIONS },
  manager: {
    name: 'Gerente',
    permissions: ALL_PERMISSIONS.filter((p) => ![...LEADERS_ONLY, 'investors:read', 'audit:read', 'settings:read'].includes(p)),
  },
  viewer: {
    name: 'Consulta',
    permissions: ['dashboard:read', 'fleet:read', 'reservations:read', 'maintenance:read', 'notifications:read'],
  },
};
