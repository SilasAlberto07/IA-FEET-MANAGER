import type { Me, Notification, Permission } from '@fleet/shared';
import { createContext, useContext } from 'react';

export interface Session {
  me: Me;
  can: (permission: Permission) => boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  notifications: Notification[];
  reloadNotifications: () => Promise<void>;
}
export const SessionContext = createContext<Session | null>(null);
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession fora da sessão');
  return session;
}
