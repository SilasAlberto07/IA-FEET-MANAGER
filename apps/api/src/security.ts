import { createHash, randomBytes } from 'node:crypto';
import type { Database, Queryable } from '@fleet/database';
import type { DataSource, Locale, Permission } from '@fleet/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from './config.ts';
import { AppError } from './errors.ts';

/** 'public' = sem login; 'authenticated' = qualquer usuário logado; ou uma permissão específica. */
export type Access = 'public' | 'authenticated' | Permission;

export interface Principal {
  userId: string; name: string; email: string | null; viaDevice: boolean; locale: Locale;
  organizationId: string; organizationName: string; role: string;
  permissions: Set<Permission>; source: DataSource;
}

declare module 'fastify' {
  interface FastifyContextConfig { access?: Access }
  interface FastifyRequest { principal: Principal | null }
}

const SESSION_HOURS = 12;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
/** Em produção, o prefixo __Host- faz o navegador exigir https e o domínio exato. */
export const cookieName = (config: Config) => (config.env === 'production' ? '__Host-fleet_session' : 'fleet_session');
const cookieOptions = (config: Config) => ({ path: '/', httpOnly: true, sameSite: 'strict', secure: config.env === 'production' }) as const;

export async function startSession(db: Queryable, config: Config, reply: FastifyReply, userId: string, organizationId: string) {
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM sessions WHERE expires_at < now()');
  await db.query('INSERT INTO sessions (token_hash, user_id, organization_id, expires_at) VALUES ($1, $2, $3, now() + make_interval(hours => $4::int))',
    [hashToken(token), userId, organizationId, SESSION_HOURS]);
  reply.setCookie(cookieName(config), token, { ...cookieOptions(config), maxAge: SESSION_HOURS * 3600 });
}

const DEVICE_DAYS = 180;
/** Nome simples do aparelho, para o diretor reconhecer na lista. */
export function deviceName(request: FastifyRequest): string {
  const agent = request.headers['user-agent'] ?? '';
  return ([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Macintosh/, 'Mac']] as const).find(([test]) => test.test(agent))?.[1] ?? 'Aparelho';
}
/** Sessão longa de um aparelho ativado. Vence após 180 dias sem uso e pode ser removida em Configurações. */
export async function startDeviceSession(db: Queryable, config: Config, reply: FastifyReply, userId: string, organizationId: string, device: string) {
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO sessions (token_hash, user_id, organization_id, device_name, expires_at) VALUES ($1, $2, $3, $4, now() + make_interval(days => $5::int))',
    [hashToken(token), userId, organizationId, device, DEVICE_DAYS]);
  reply.setCookie(cookieName(config), token, { ...cookieOptions(config), maxAge: DEVICE_DAYS * 86_400 });
}
/** Cada uso empurra o vencimento para a frente. */
export async function renewDeviceSession(db: Queryable, config: Config, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[cookieName(config)];
  if (!token) return;
  await db.query('UPDATE sessions SET last_used_at = now(), expires_at = now() + make_interval(days => $2::int) WHERE token_hash = $1 AND device_name IS NOT NULL', [hashToken(token), DEVICE_DAYS]);
  reply.setCookie(cookieName(config), token, { ...cookieOptions(config), maxAge: DEVICE_DAYS * 86_400 });
}
export const isCurrentSession = (config: Config, request: FastifyRequest, tokenHash: string) => hashToken(request.cookies[cookieName(config)] ?? '') === tokenHash;

export async function endSession(db: Queryable, config: Config, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[cookieName(config)];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  reply.clearCookie(cookieName(config), cookieOptions(config));
}

/** Lê usuário, papel e permissões do banco a cada pedido: retirar um acesso vale na hora. */
async function loadPrincipal(db: Queryable, token: string): Promise<Principal | null> {
  const [row] = await db.query<Omit<Principal, 'permissions'> & { permissions: Permission[] }>(
    `SELECT u.id AS "userId", u.name, u.email, u.locale, s.device_name IS NOT NULL AS "viaDevice", o.id AS "organizationId", o.name AS "organizationName", r.name AS role,
       coalesce((SELECT provider FROM integration_configurations WHERE organization_id = o.id AND is_active), 'rental_platform') AS source,
       ARRAY(SELECT permission_key FROM role_permissions WHERE role_id = r.id ORDER BY 1) AS permissions
     FROM sessions s
     JOIN users u ON u.id = s.user_id AND u.is_active
     JOIN organization_members m ON m.user_id = s.user_id AND m.organization_id = s.organization_id
     JOIN organizations o ON o.id = m.organization_id
     JOIN roles r ON r.id = m.role_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`, [hashToken(token)]);
  return row ? { ...row, permissions: new Set(row.permissions) } : null;
}

export function registerSecurity(app: FastifyInstance, db: Database, config: Config) {
  app.decorateRequest('principal', null);

  // Negar por padrão: rota de API sem "access" impede o servidor de iniciar.
  app.addHook('onRoute', (route) => {
    if (route.url.startsWith('/api') && !route.config?.access) throw new Error(`A rota ${route.method} ${route.url} não declara "access".`);
  });

  app.addHook('onRequest', async (request) => {
    const access = request.routeOptions.config.access;
    if (!access) return; // arquivos do site e 404

    // Proteção contra pedidos forjados por outros sites (CSRF), além do cookie SameSite=Strict.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const origin = request.headers.origin;
      const site = request.headers['sec-fetch-site'];
      if (origin ? origin !== config.origin && !config.lanOrigins?.includes(origin) : site !== undefined && site !== 'same-origin') {
        throw new AppError(403, 'invalid_origin', 'Origem do pedido não permitida.');
      }
    }
    if (access === 'public') return;

    const token = request.cookies[cookieName(config)];
    request.principal = token ? await loadPrincipal(db, token) : null;
    if (!request.principal) throw new AppError(401, 'unauthenticated', 'Entre na sua conta para continuar.');
    if (access !== 'authenticated' && !request.principal.permissions.has(access)) {
      throw new AppError(403, 'forbidden', 'Seu papel não tem permissão para isto.');
    }
  });
}

export function principalOf(request: FastifyRequest): Principal {
  if (!request.principal) throw new AppError(401, 'unauthenticated', 'Entre na sua conta para continuar.');
  return request.principal;
}
