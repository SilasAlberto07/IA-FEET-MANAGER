import type { Queryable } from '@fleet/database';
import type { Severity } from '@fleet/shared';

export interface OutgoingNotification { organizationId: string; userId: string; severity: Severity; title: string; body: string; isDemo?: boolean }

/** Um canal de entrega. E-mail, SMS e push entram aqui em fases futuras. */
export interface NotificationChannel { deliver(db: Queryable, notification: OutgoingNotification): Promise<void> }

export const inAppChannel: NotificationChannel = {
  async deliver(db, n) {
    await db.query('INSERT INTO notifications (organization_id, user_id, severity, title, body, is_demo) VALUES ($1, $2, $3, $4, $5, $6)',
      [n.organizationId, n.userId, n.severity, n.title, n.body, n.isDemo ?? false]);
  },
};

export async function notify(db: Queryable, notification: OutgoingNotification, channels: NotificationChannel[] = [inAppChannel]) {
  for (const channel of channels) await channel.deliver(db, notification);
}
