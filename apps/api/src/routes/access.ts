import { createHash, randomInt } from 'node:crypto';
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword, type Queryable } from '@fleet/database';
import { z } from 'zod';
import type { RouteContext } from '../app.ts';
import { AppError, notFound } from '../errors.ts';
import { deviceName, endSession, principalOf, startDeviceSession, startSession } from '../security.ts';
import { audit } from '../services/audit.ts';

const CODE_MINUTES = 30;
/** Sem letras e números parecidos (0/O, 1/I/L), para ditar por telefone. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const hashCode = (code: string) => createHash('sha256').update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
const nameField = z.string().trim().min(2).max(80);
const passwordField = z.string().min(MIN_PASSWORD_LENGTH).max(200);
const limited = { max: 10, timeWindow: '1 minute' };

/** Empresa cujo diretor ainda não criou login. null = não há nada a configurar. */
async function pendingSetup(db: Queryable): Promise<{ organizationId: string; roleId: string; userId: string | null } | null> {
  const [row] = await db.query<{ organizationId: string; roleId: string; userId: string | null }>(
    `SELECT o.id AS "organizationId", r.id AS "roleId", (SELECT m.user_id FROM organization_members m WHERE m.role_id = r.id LIMIT 1) AS "userId"
     FROM organizations o JOIN roles r ON r.organization_id = o.id AND r.key = 'director'
     WHERE NOT EXISTS (SELECT 1 FROM organization_members m JOIN users u ON u.id = m.user_id WHERE m.role_id = r.id AND u.password_hash IS NOT NULL)
     ORDER BY o.created_at LIMIT 1`);
  return row ?? null;
}

/** O dono da empresa. Existe um por empresa, sem senha. */
async function ownerOf(tx: Queryable, organizationId: string, name?: string): Promise<string> {
  const [found] = await tx.query<{ id: string }>(
    `SELECT m.user_id AS id FROM organization_members m JOIN roles r ON r.id = m.role_id AND r.key = 'company_owner' WHERE m.organization_id = $1 LIMIT 1`, [organizationId]);
  if (found) {
    if (name) await tx.query('UPDATE users SET name = $2 WHERE id = $1', [found.id, name]);
    return found.id;
  }
  if (!name) throw new AppError(400, 'invalid_request', 'Informe o nome do dono.');
  const [user] = await tx.query<{ id: string }>('INSERT INTO users (name) VALUES ($1) RETURNING id', [name]);
  await tx.query(`INSERT INTO organization_members (organization_id, user_id, role_id) SELECT $1, $2, id FROM roles WHERE organization_id = $1 AND key = 'company_owner'`, [organizationId, user!.id]);
  return user!.id;
}

export function accessRoutes({ app, db, config, mailer }: RouteContext) {
  // Primeiro acesso: só no computador de desenvolvimento, nunca pela rede nem em produção (lá se usa db:bootstrap).
  const maySetup = config.env !== 'production' && !config.lanOrigins?.length;

  app.get('/api/setup', { config: { access: 'public' } }, async () => {
    const pending = config.env !== 'production' && (await pendingSetup(db)) !== null;
    return { needed: pending && maySetup, onlyOnComputer: pending && !maySetup, recovery: mailer !== null };
  });

  app.post('/api/setup', { config: { access: 'public', rateLimit: limited } }, async (request, reply) => {
    const body = z.object({ name: nameField, email: z.email().max(254), password: passwordField }).parse(request.body);
    const hash = await hashPassword(body.password);
    await db.transaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('setup'))"); // dois pedidos juntos não criam dois diretores
      const pending = maySetup ? await pendingSetup(tx) : null;
      if (!pending) throw new AppError(409, 'already_set_up', 'O login do diretor já foi criado.');
      if ((await tx.query('SELECT 1 FROM users WHERE lower(email) = lower($1) AND id IS DISTINCT FROM $2', [body.email, pending.userId])).length) throw new AppError(409, 'email_in_use', 'Este e-mail já tem acesso.');
      let userId = pending.userId;
      if (userId) await tx.query('UPDATE users SET name = $2, email = $3, password_hash = $4, is_active = true WHERE id = $1', [userId, body.name, body.email, hash]);
      else {
        const [user] = await tx.query<{ id: string }>('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id', [body.name, body.email, hash]);
        userId = user!.id;
        await tx.query('INSERT INTO organization_members (organization_id, user_id, role_id) VALUES ($1, $2, $3)', [pending.organizationId, userId, pending.roleId]);
      }
      await startSession(tx, config, reply, userId, pending.organizationId);
      await audit(tx, request, { organizationId: pending.organizationId, actorId: userId, action: 'auth.setup' });
    });
    return reply.status(204).send();
  });

  /** Nome, e-mail e senha de quem entra com senha. Sempre pede a senha atual. */
  app.patch('/api/me/account', { config: { access: 'authenticated', rateLimit: limited } }, async (request, reply) => {
    const me = principalOf(request);
    const body = z.object({ name: nameField, email: z.email().max(254), current: z.string().min(1).max(200), next: passwordField.or(z.literal('')).optional() }).parse(request.body);
    const [user] = await db.query<{ hash: string | null }>('SELECT password_hash AS hash FROM users WHERE id = $1', [me.userId]);
    if (!user?.hash) throw new AppError(409, 'no_password', 'Este acesso não usa senha.');
    if (!(await verifyPassword(body.current, user.hash))) throw new AppError(400, 'wrong_password', 'A senha atual não confere.');
    const hash = body.next ? await hashPassword(body.next) : null;
    await db.transaction(async (tx) => {
      if ((await tx.query('SELECT 1 FROM users WHERE lower(email) = lower($1) AND id <> $2', [body.email, me.userId])).length) throw new AppError(409, 'email_in_use', 'Este e-mail já tem acesso.');
      await tx.query('UPDATE users SET name = $2, email = $3, password_hash = coalesce($4, password_hash) WHERE id = $1', [me.userId, body.name, body.email, hash]);
      await tx.query('DELETE FROM password_resets WHERE user_id = $1', [me.userId]); // cancela recuperações em andamento
      if (hash) { // senha nova derruba as outras sessões
        await tx.query('DELETE FROM sessions WHERE user_id = $1', [me.userId]);
        await startSession(tx, config, reply, me.userId, me.organizationId);
      }
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: hash ? 'auth.password_changed' : 'auth.account_changed' });
    });
    return reply.status(204).send();
  });

  // ---- Dono da empresa: entra sem senha, em aparelho ativado
  const ownerBody = z.object({ name: nameField.optional() });

  app.post('/api/owner/code', { config: { access: 'users:manage' } }, async (request, reply) => {
    const me = principalOf(request);
    const { name } = ownerBody.parse(request.body);
    const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    await db.transaction(async (tx) => {
      const owner = await ownerOf(tx, me.organizationId, name);
      await tx.query('DELETE FROM activation_codes WHERE user_id = $1 OR expires_at < now()', [owner]); // só o último código vale
      await tx.query('INSERT INTO activation_codes (code_hash, organization_id, user_id, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4::int))', [hashCode(code), me.organizationId, owner, CODE_MINUTES]);
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'owner.code_created', entityType: 'user', entityId: owner });
    });
    return reply.status(201).send({ code: `${code.slice(0, 4)}-${code.slice(4)}`, minutes: CODE_MINUTES });
  });

  app.post('/api/activate', { config: { access: 'public', rateLimit: limited } }, async (request, reply) => {
    const { code } = z.object({ code: z.string().min(1).max(40) }).parse(request.body);
    await db.transaction(async (tx) => {
      const [used] = await tx.query<{ userId: string; organizationId: string }>(
        'DELETE FROM activation_codes WHERE code_hash = $1 AND expires_at > now() RETURNING user_id AS "userId", organization_id AS "organizationId"', [hashCode(code)]);
      if (!used) throw new AppError(401, 'invalid_code', 'Código inválido ou vencido.');
      const device = deviceName(request);
      await startDeviceSession(tx, config, reply, used.userId, used.organizationId, device);
      await audit(tx, request, { organizationId: used.organizationId, actorId: used.userId, action: 'owner.device_activated', metadata: { device } });
    });
    return reply.status(204).send();
  });

  /** O diretor entrou no aparelho do dono e o entrega a ele: a sessão do diretor termina aqui. */
  app.post('/api/owner/this-device', { config: { access: 'users:manage' } }, async (request, reply) => {
    const me = principalOf(request);
    if (me.viaDevice) throw new AppError(409, 'already_owner_device', 'Este aparelho já é do dono.');
    const { name } = ownerBody.parse(request.body);
    await db.transaction(async (tx) => {
      const owner = await ownerOf(tx, me.organizationId, name);
      const device = deviceName(request);
      await endSession(tx, config, request, reply);
      await startDeviceSession(tx, config, reply, owner, me.organizationId, device);
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'owner.device_activated', entityType: 'user', entityId: owner, metadata: { device } });
    });
    return reply.status(204).send();
  });

  app.delete('/api/owner/devices/:id', { config: { access: 'users:manage' } }, async (request, reply) => {
    const me = principalOf(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    await db.transaction(async (tx) => {
      const gone = await tx.query('DELETE FROM sessions WHERE id = $1 AND organization_id = $2 AND device_name IS NOT NULL RETURNING id', [id, me.organizationId]);
      if (!gone.length) throw notFound();
      await audit(tx, request, { organizationId: me.organizationId, actorId: me.userId, action: 'owner.device_removed', entityType: 'session', entityId: id });
    });
    return reply.status(204).send();
  });
}
