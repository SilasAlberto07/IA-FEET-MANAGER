import { addMember, createOrganization, migrate, openDatabase, seedDemo, loadEnvironment, type Database } from '@fleet/database';
import type { Dashboard, Reservation, Sourced } from '@fleet/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { parseConfig, type Config } from '../src/config.ts';

const PASSWORD = 'senha-de-teste-123';
const person = (name: string) => ({ name, email: `${name}@test.local`, password: PASSWORD });
const config: Config = { env: 'test', databaseUrl: '', host: '', port: 0, origin: 'http://localhost:5173', trustProxy: false };

let db: Database;
let app: FastifyInstance;
let orgA: Awaited<ReturnType<typeof seedDemo>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;
const cookies: Record<string, string> = {};

beforeAll(async () => {
  loadEnvironment();
  const url = process.env.TEST_DATABASE_URL ?? 'pglite://memory';
  db = await openDatabase(url);
  if (!url.startsWith('pglite')) {
    if (!new URL(url).pathname.includes('test')) throw new Error('O banco de testes precisa ter "test" no nome.');
    await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  }
  await migrate(db);
  orgA = await seedDemo(db, person('owner'), person('viewer'));
  orgB = await db.transaction((tx) => createOrganization(tx, 'Outra Empresa', person('stranger')));
  await db.transaction((tx) => addMember(tx, orgA.organizationId, orgA.roleIds.manager, person('manager')));
  app = await buildApp(config, db);
  for (const who of ['owner', 'viewer', 'manager', 'stranger']) cookies[who] = await login(who);
});
afterAll(async () => { await app?.close(); await db?.close(); });

async function login(who: string, password = PASSWORD) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: `${who}@test.local`, password } });
  expect(r.statusCode).toBe(204);
  return String(r.headers['set-cookie']).split(';')[0]!;
}
const get = (who: string, url: string) => app.inject({ url, headers: { cookie: cookies[who]! } });
const post = (who: string, url: string, payload: object, headers = {}) => app.inject({ method: 'POST', url, payload, headers: { cookie: cookies[who]!, ...headers } });

describe('banco', () => {
  it('não reaplica migrações', async () => expect(await migrate(db)).toEqual([]));
  it('bloqueia alterar, apagar ou truncar a auditoria', async () => {
    for (const sql of ["UPDATE audit_logs SET action = 'x'", 'DELETE FROM audit_logs', 'TRUNCATE audit_logs']) {
      await expect(db.query(sql)).rejects.toThrow(/append-only/);
    }
  });
  it('impede ligar registros de empresas diferentes', async () => {
    await expect(db.query('INSERT INTO conversations (organization_id, user_id, agent_id) VALUES ($1, $2, $3)',
      [orgA.organizationId, orgA.ownerId, orgB.agentId])).rejects.toThrow(/foreign key/);
  });
  it('aceita só um provedor ativo por empresa', async () => {
    await expect(db.query("UPDATE integration_configurations SET is_active = true WHERE organization_id = $1 AND provider = 'rental_platform'",
      [orgA.organizationId])).rejects.toThrow(/integration_one_active/);
  });
});

describe('autenticação', () => {
  it('guarda a sessão em cookie HttpOnly e só o hash no banco', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'OWNER@test.local', password: PASSWORD } });
    const cookie = String(r.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const token = cookie.split(';')[0]!.split('=')[1]!;
    expect(await db.query('SELECT 1 FROM sessions WHERE token_hash = $1', [token])).toHaveLength(0);
  });
  it('responde igual para senha errada e e-mail inexistente', async () => {
    const attempt = async (email: string) => (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: 'errada' } })).json().error.code;
    expect(await attempt('owner@test.local')).toBe('invalid_credentials');
    expect(await attempt('ninguem@test.local')).toBe('invalid_credentials');
  });
  it('logout invalida a sessão no servidor', async () => {
    cookies.temp = await login('owner');
    expect((await post('temp', '/api/auth/logout', {})).statusCode).toBe(204);
    expect((await get('temp', '/api/me')).statusCode).toBe(401);
  });
  it('recusa sessão expirada', async () => {
    cookies.temp = await login('stranger');
    await db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1", [orgB.ownerId]);
    expect((await get('temp', '/api/me')).statusCode).toBe(401);
    cookies.stranger = await login('stranger');
  });
  it('bloqueia usuário desativado na hora', async () => {
    await db.query("UPDATE users SET is_active = false WHERE email = 'manager@test.local'");
    expect((await get('manager', '/api/me')).statusCode).toBe(401);
    await db.query("UPDATE users SET is_active = true WHERE email = 'manager@test.local'");
    expect((await get('manager', '/api/me')).statusCode).toBe(200);
  });
  it('limita tentativas de login', async () => {
    const isolated = await buildApp(config, db);
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await isolated.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'x@y.z', password: 'x' } })).statusCode);
    expect(codes.at(-2)).toBe(401);
    expect(codes.at(-1)).toBe(429);
    await isolated.close();
  });
});

describe('autorização', () => {
  const guarded = ['me', 'dashboard', 'fleet', 'reservations', 'customers', 'finance', 'maintenance', 'reports/daily', 'agents', 'notifications', 'audit-logs', 'settings'];
  it.each(guarded)('exige login em /api/%s', async (path) => expect((await app.inject(`/api/${path}`)).statusCode).toBe(401));
  it.each(guarded)('proprietário acessa /api/%s', async (path) => expect((await get('owner', `/api/${path}`)).statusCode).toBe(200));
  it.each(['customers', 'finance', 'reports/daily', 'agents', 'audit-logs', 'settings'])('papel Consulta é barrado em /api/%s', async (path) =>
    expect((await get('viewer', `/api/${path}`)).statusCode).toBe(403));

  it('remove dados restritos da resposta, não só da tela', async () => {
    const dashboard = (await get('viewer', '/api/dashboard')).json<Sourced<Dashboard>>().data;
    expect(dashboard.summary).not.toBeNull();
    expect(dashboard.telemetry).toBeNull();
    expect([dashboard.finance, dashboard.approvals, dashboard.tasks]).toEqual([null, null, null]);
    const reservations = (await get('viewer', '/api/reservations')).json<Sourced<Reservation[]>>().data;
    expect(reservations.every((r) => r.customerName === null)).toBe(true);
  });
  it('recusa iniciar com rota de API sem controle de acesso', async () => {
    const other = await buildApp(config, db);
    expect(() => other.get('/api/esquecida', async () => 'x')).toThrow(/não declara/);
    await other.close();
  });
  it('recusa pedido vindo de outro site', async () => {
    expect((await post('owner', '/api/notifications/read', {}, { origin: 'https://evil.example' })).statusCode).toBe(403);
    expect((await post('owner', '/api/notifications/read', {}, { 'sec-fetch-site': 'cross-site' })).statusCode).toBe(403);
  });
});

describe('separação entre empresas', () => {
  it('uma empresa não lê nem altera dados da outra', async () => {
    const [approval] = await db.query<{ id: string }>('SELECT id FROM approvals WHERE organization_id = $1 LIMIT 1', [orgA.organizationId]);
    expect((await post('stranger', `/api/approvals/${approval!.id}/decision`, { decision: 'approved' })).statusCode).toBe(404);
    expect((await get('stranger', `/api/agents/${orgA.agentId}/conversation`)).statusCode).toBe(404);
    expect((await get('stranger', '/api/notifications')).json()).toEqual([]);
    expect((await get('stranger', '/api/settings')).json().members).toHaveLength(1);
  });
});

describe('aprovações, conversas e notificações', () => {
  it('decide uma única vez, com auditoria', async () => {
    const [approval] = (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>().data.approvals!;
    const url = `/api/approvals/${approval!.id}/decision`;
    expect((await post('manager', url, { decision: 'approved' })).statusCode).toBe(403);
    const codes = (await Promise.all([post('owner', url, { decision: 'approved' }), post('owner', url, { decision: 'rejected' })])).map((r) => r.statusCode).sort();
    expect(codes).toEqual([204, 409]);
    expect(await db.query("SELECT 1 FROM audit_logs WHERE entity_id = $1 AND action LIKE 'approval.%'", [approval!.id])).toHaveLength(1);
  });
  it('salva a mensagem, não inventa resposta do agente e mantém a conversa privada', async () => {
    const url = `/api/agents/${orgA.agentId}/conversation`;
    expect((await post('owner', url, { body: 'Olá, Alex' })).statusCode).toBe(201);
    expect((await post('owner', url, { body: '   ' })).statusCode).toBe(400);
    const mine = (await get('owner', url)).json();
    expect(mine.repliesEnabled).toBe(false);
    expect(mine.messages).toMatchObject([{ sender: 'user', body: 'Olá, Alex' }]);
    expect((await get('manager', url)).json().messages).toEqual([]);
    const log = await db.query('SELECT metadata FROM audit_logs');
    expect(JSON.stringify(log)).not.toContain('Olá, Alex');
  });
  it('marca notificações como lidas', async () => {
    const unread = async () => (await get('owner', '/api/notifications')).json().filter((n: { readAt: string | null }) => !n.readAt);
    const [first] = await unread();
    expect((await unread()).length).toBe(3);
    await post('owner', '/api/notifications/read', { id: first.id });
    expect((await unread()).length).toBe(2);
    await post('owner', '/api/notifications/read', {});
    expect((await unread()).length).toBe(0);
  });
});

describe('indicadores do painel', () => {
  it('histórico e ocupação batem com a situação atual da frota', async () => {
    const d = (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>().data;
    expect(d.utilization).toHaveLength(14);
    for (const day of d.utilization!) expect(day.rented + day.available + day.maintenance).toBe(d.summary!.vehicles);
    expect(d.utilization!.at(-1)).toMatchObject({ date: d.today, rented: d.summary!.rented, available: d.summary!.available, maintenance: d.summary!.maintenance });
    for (const c of d.occupancy!) { expect(c.percent).toBeGreaterThanOrEqual(0); expect(c.percent).toBeLessThanOrEqual(100); }
  });
  it('só rastreia veículos alugados', async () => {
    const d = (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>().data;
    const rented = d.board!.vehicles.filter((v) => v.status === 'rented').map((v) => v.id);
    expect(d.telemetry!.vehicles.length).toBeGreaterThan(0);
    for (const t of d.telemetry!.vehicles) expect(rented).toContain(t.vehicleId);
  });
});

describe('integração e erros', () => {
  beforeEach(() => db.query("UPDATE integration_configurations SET is_active = (provider = 'demo') WHERE organization_id = $1", [orgB.organizationId]).then(() => {}));
  it('identifica a origem como demo', async () => {
    for (const path of ['dashboard', 'fleet', 'reservations', 'customers', 'finance', 'maintenance', 'reports/daily']) {
      expect((await get('owner', `/api/${path}`)).json().source).toBe('demo');
    }
  });
  it('sem provedor ativo responde 503 e não cai para dados demo', async () => {
    await db.query('UPDATE integration_configurations SET is_active = false WHERE organization_id = $1', [orgB.organizationId]);
    const r = await get('stranger', '/api/fleet');
    expect([r.statusCode, r.json().error.code]).toEqual([503, 'integration_not_configured']);
  });
  it('erro interno não vaza detalhes', async () => {
    const broken = await buildApp(config, { ...db, query: async () => { throw new Error('senha do banco: 123'); } });
    const r = await broken.inject('/api/health');
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain('123"');
    expect(r.body).not.toContain('senha do banco');
    expect(r.json().error.requestId).toBeTruthy();
    await broken.close();
  });
  it('produção exige PostgreSQL e https', () => {
    const base = { DATABASE_URL: 'postgres://h/d', APP_ORIGIN: 'https://a.example' };
    expect(parseConfig('production', base).env).toBe('production');
    expect(() => parseConfig('production', { ...base, DATABASE_URL: 'pglite://x' })).toThrow(/PostgreSQL/);
    expect(() => parseConfig('production', { ...base, APP_ORIGIN: 'http://a.example' })).toThrow(/https/);
    expect(() => parseConfig('development', {})).toThrow(/DATABASE_URL/);
  });
});
