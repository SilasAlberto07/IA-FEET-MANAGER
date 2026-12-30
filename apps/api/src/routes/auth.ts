import { hashPassword, verifyPassword } from '@fleet/database';
import type { Me } from '@fleet/shared';
import { z } from 'zod';
import type { RouteContext } from '../app.ts';
import { AppError } from '../errors.ts';
import { endSession, principalOf, renewDeviceSession, startSession } from '../security.ts';
import { audit } from '../services/audit.ts';

const credentials = z.object({ email: z.string().trim().min(3).max(254), password: z.string().min(1).max(200) });

export async function authRoutes({ app, db, config }: RouteContext) {
  // Conferido quando o e-mail não existe, para o tempo de resposta não revelar quem tem conta.
  const decoyHash = await hashPassword('senha-que-ninguem-usa');

  app.post('/api/auth/login', { config: { access: 'public', rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { email, password } = credentials.parse(request.body);
    const [user] = await db.query<{ id: string; password_hash: string | null; is_active: boolean; organization_id: string }>(
      `SELECT u.id, u.password_hash, u.is_active, m.organization_id FROM users u
       JOIN organization_members m ON m.user_id = u.id JOIN organizations o ON o.id = m.organization_id
       WHERE lower(u.email) = lower($1) ORDER BY o.created_at LIMIT 1`, [email]);
    const valid = await verifyPassword(password, user?.password_hash ?? decoyHash);
    if (!user || !valid || !user.is_active) {
      await audit(db, request, { organizationId: user?.organization_id ?? null, actorId: user?.id ?? null, action: 'auth.login_failed' });
      throw new AppError(401, 'invalid_credentials', 'E-mail ou senha incorretos.');
    }
    await db.transaction(async (tx) => {
      await startSession(tx, config, reply, user.id, user.organization_id);
      await audit(tx, request, { organizationId: user.organization_id, actorId: user.id, action: 'auth.login' });
    });
    return reply.status(204).send();
  });

  app.post('/api/auth/logout', { config: { access: 'authenticated' } }, async (request, reply) => {
    const me = principalOf(request);
    await db.transaction(async (tx) => {
      await endSession(tx, config, request, reply);
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'auth.logout' });
    });
    return reply.status(204).send();
  });

  app.get('/api/me', { config: { access: 'authenticated' } }, async (request, reply): Promise<Me> => {
    const p = principalOf(request);
    if (p.viaDevice) await renewDeviceSession(db, config, request, reply);
    return {
      user: { id: p.userId, name: p.name, email: p.email, locale: p.locale },
      organization: { id: p.organizationId, name: p.organizationName },
      viaDevice: p.viaDevice, role: p.role, permissions: [...p.permissions], source: p.source,
    };
  });

  app.patch('/api/me', { config: { access: 'authenticated' } }, async (request, reply) => {
    const { locale } = z.object({ locale: z.enum(['pt-BR', 'en-US']) }).parse(request.body);
    await db.query('UPDATE users SET locale = $1 WHERE id = $2', [locale, principalOf(request).userId]);
    return reply.status(204).send();
  });
}
