import { addMember, createOrganization, migrate, openDatabase, syncAllAgents, seedDemo, loadEnvironment, type Database } from '@fleet/database';
import { AGENT_ROSTER } from '@fleet/shared';
import type { Agent, Dashboard, Reservation, Sourced } from '@fleet/shared';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { monitorAll } from '../src/services/monitor.ts';
import type { Mail } from '../src/services/mailer.ts';
import { parseConfig, type Config } from '../src/config.ts';

const PASSWORD = 'senha-de-teste-123';
const person = (name: string) => ({ name, email: `${name}@test.local`, password: PASSWORD });
const config: Config = { env: 'test', databaseUrl: '', host: '', port: 0, origin: 'http://localhost:5173', trustProxy: false };

let db: Database;
let app: FastifyInstance;
let orgA: Awaited<ReturnType<typeof seedDemo>>;
let orgB: Awaited<ReturnType<typeof createOrganization>>;
const sent: Mail[] = [];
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
  await tick();
  app = await buildApp(config, db, undefined, async (mail) => { sent.push(mail); });
  for (const who of ['owner', 'viewer', 'manager', 'stranger']) cookies[who] = await login(who);
});
afterAll(async () => { await app?.close(); await db?.close(); });

const tick = () => monitorAll(db, (error) => { throw error; });

let logins = 0;
async function login(who: string, password = PASSWORD) {
  // cada login de um endereço diferente, para não esbarrar no limite de tentativas
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: `${who}@test.local`, password }, remoteAddress: `10.0.0.${++logins}` });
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
  const guarded = ['me', 'dashboard', 'fleet', 'reservations', 'customers', 'finance', 'payments', 'investors', 'cases', 'maintenance', 'reports/daily', 'agents', 'notifications', 'audit-logs', 'settings'];
  it.each(guarded)('exige login em /api/%s', async (path) => expect((await app.inject(`/api/${path}`)).statusCode).toBe(401));
  it.each(guarded)('diretor acessa /api/%s', async (path) => expect((await get('owner', `/api/${path}`)).statusCode).toBe(200));
  it.each(['customers', 'finance', 'payments', 'investors', 'cases', 'reports/daily', 'agents', 'audit-logs', 'settings'])('papel Consulta é barrado em /api/%s', async (path) =>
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
  it('aceita o endereço do Wi-Fi só quando o teste no celular está ligado', async () => {
    const origin = 'http://192.168.0.10:5173';
    expect((await post('owner', '/api/notifications/read', { id: orgA.agentId }, { origin })).statusCode).toBe(403);
    const phone = await buildApp({ ...config, lanOrigins: [origin] }, db);
    const send = (from: string) => phone.inject({ method: 'POST', url: '/api/notifications/read', payload: { id: orgA.agentId }, headers: { cookie: cookies.owner!, origin: from } });
    expect((await send(origin)).statusCode).toBe(204);
    expect((await send('http://192.168.0.99:5173')).statusCode).toBe(403);
    await phone.close();
  });
  it('recusa pedido vindo de outro site', async () => {
    expect((await post('owner', '/api/notifications/read', {}, { origin: 'https://evil.example' })).statusCode).toBe(403);
    expect((await post('owner', '/api/notifications/read', {}, { 'sec-fetch-site': 'cross-site' })).statusCode).toBe(403);
  });
});

describe('agentes', () => {
  const list = async () => (await get('owner', '/api/agents')).json<Agent[]>();

  it('mostra os dez, com perfil completo e todos planejados', async () => {
    const agents = await list();
    expect(agents.map((a) => a.name)).toEqual(['Alex', 'Sarah', 'Michael', 'David', 'Emily', 'Olivia', 'James', 'Sophia', 'Daniel', 'Alexandra']);
    for (const a of agents) {
      expect(a.status).toBe('planned');
      expect(a.department && a.title).toBeTruthy();
      expect(a.responsibilities['pt-BR'].length).toBeGreaterThan(0);
      expect(a.responsibilities['en-US']).toHaveLength(a.responsibilities['pt-BR'].length);
      expect(a.permissions.length).toBeGreaterThan(0);
      expect(Object.values(a.readiness)).toEqual([false, false, false, false, false]);
    }
  });
  it('auditor é independente: não responde ao Alex e não altera nada', async () => {
    const agents = await list();
    const [alex, daniel] = [agents.find((a) => a.name === 'Alex')!, agents.find((a) => a.name === 'Daniel')!];
    expect([alex.reportsTo, daniel.reportsTo]).toEqual([null, null]);
    expect(agents.filter((a) => a !== alex && a !== daniel).every((a) => a.reportsTo === 'Alex')).toBe(true);
    expect(daniel.permissions.some((p) => /write|publish|message|assign|pay/.test(p.key))).toBe(false);
  });
  it('o banco recusa ativar um agente incompleto', async () => {
    const where = "WHERE organization_id = $1 AND key = 'finance'";
    const run = (set: string) => db.query(`UPDATE agents SET ${set} ${where}`, [orgA.organizationId]);
    await expect(run("status = 'active'")).rejects.toThrow(/only_when_ready/);
    await expect(run("status = 'active', instructions_ready = true, permissions_ready = true, tools_ready = true, functionality_ready = true")).rejects.toThrow(/only_when_ready/);
  });
  it('não aceita conversa com agente ainda não implementado', async () => {
    const sarah = (await list()).find((a) => a.name === 'Sarah')!;
    const r = await post('owner', `/api/agents/${sarah.id}/conversation`, { body: 'Olá' });
    expect([r.statusCode, r.json().error.code]).toEqual([409, 'agent_not_available']);
  });
  it('atualizar o catálogo de novo não duplica nem mexe no status', async () => {
    await db.query("UPDATE agents SET status = 'in_development' WHERE organization_id = $1 AND key = 'general_manager'", [orgA.organizationId]);
    expect(await syncAllAgents(db)).toBe(0);
    const agents = await list();
    expect(agents).toHaveLength(AGENT_ROSTER.length);
    expect(agents[0]!.status).toBe('in_development');
    await db.query("UPDATE agents SET status = 'planned' WHERE organization_id = $1", [orgA.organizationId]);
  });
});

describe('separação entre empresas', () => {
  it('uma empresa não lê nem altera dados da outra', async () => {
    const [approval] = await db.query<{ id: string }>('SELECT id FROM approvals WHERE organization_id = $1 LIMIT 1', [orgA.organizationId]);
    expect((await post('stranger', `/api/approvals/${approval!.id}/decision`, { decision: 'approved' })).statusCode).toBe(404);
    expect((await get('stranger', `/api/agents/${orgA.agentId}/conversation`)).statusCode).toBe(404);
    const mine = new Set((await get('owner', '/api/notifications')).json().map((n: { id: string }) => n.id));
    expect((await get('stranger', '/api/notifications')).json().some((n: { id: string }) => mine.has(n.id))).toBe(false);
    expect((await get('stranger', '/api/settings')).json().owner).toEqual({ name: null, devices: [] });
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
    const total = (await get('owner', '/api/notifications')).json().length;
    expect(total).toBeGreaterThan(2);
    const unread = async () => (await get('owner', '/api/notifications')).json().filter((n: { readAt: string | null }) => !n.readAt);
    const [first] = await unread();
    expect((await unread()).length).toBe(total);
    await post('owner', '/api/notifications/read', { id: first.id });
    expect((await unread()).length).toBe(total - 1);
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
  it('mapa mostra os 12 Corolla, com a mesma situação da frota', async () => {
    const d = (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>().data;
    expect(d.board!.vehicles).toHaveLength(12);
    expect(d.board!.vehicles.every((v) => v.make === 'Toyota' && v.model === 'Corolla')).toBe(true);
    expect(d.telemetry!.vehicles.map((t) => [t.vehicleId, t.status])).toEqual(d.board!.vehicles.map((v) => [v.id, v.status]));
    for (const t of d.telemetry!.vehicles) {
      expect(Boolean(t.reservationId)).toBe(t.status === 'rented');
      if (t.status !== 'rented') expect(t.speedMph).toBe(0);
      for (const n of [t.position.x, t.position.y]) { expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(100); }
    }
  });
});

describe('simulação e vigilância', () => {
  const tasks = async () => (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>().data.tasks!;
  const byRule = async (rule: string) => (await tasks()).filter((t) => t.finding?.rule === rule);
  const simulate = (event: string, who = 'owner') => post(who, '/api/simulation/events', { event });

  it('estreia com alertas, cada um com tarefa do agente certo e aviso', async () => {
    const owners = { late_return: 'Michael', payment_overdue: 'Emily', maintenance_due: 'James', complaint_waiting: 'Sarah', payout_overdue: 'Olivia' };
    for (const [rule, agent] of Object.entries(owners)) {
      const found = await byRule(rule);
      expect(found.length, rule).toBeGreaterThan(0);
      expect(found.every((t) => t.assignee === agent)).toBe(true);
    }
    const agents = (await get('owner', '/api/agents')).json<Agent[]>();
    expect(agents.reduce((s, a) => s + a.openTasks, 0)).toBe((await tasks()).length);
  });
  it('rodar de novo no mesmo dia não duplica nada', async () => {
    const count = async () => (await db.query('SELECT (SELECT count(*)::int FROM findings) f, (SELECT count(*)::int FROM tasks) t, (SELECT count(*)::int FROM notifications) n, (SELECT count(*)::int FROM reservations) r'))[0];
    const before = await count();
    await tick(); await tick();
    expect(await count()).toEqual(before);
  });
  it.each(['reservation_conflict', 'late_return', 'payment_overdue', 'maintenance_due', 'complaint_waiting', 'payout_overdue', 'inconsistency'])('%s: simular abre o alerta e a solução encerra a tarefa', async (event) => {
    const before = (await byRule(event)).map((t) => t.id);
    expect((await simulate(event)).statusCode).toBe(204);
    const added = (await byRule(event)).filter((t) => !before.includes(t.id));
    expect(added).toHaveLength(1);
    expect(added[0]!.finding!.canSimulateFix).toBe(true);
    expect((await post('owner', `/api/findings/${added[0]!.finding!.id}/simulate-fix`, {})).statusCode).toBe(204);
    expect((await byRule(event)).map((t) => t.id)).toEqual(before);
    expect(await db.query("SELECT status FROM tasks WHERE id = $1", [added[0]!.id])).toEqual([{ status: 'done' }]);
    expect((await post('owner', `/api/findings/${added[0]!.finding!.id}/simulate-fix`, {})).statusCode).toBe(404);
  });
  it('só o proprietário simula, e só na própria empresa', async () => {
    expect((await simulate('late_return', 'manager')).statusCode).toBe(403);
    const [mine] = (await tasks()).filter((t) => t.finding);
    expect((await post('stranger', `/api/findings/${mine!.finding!.id}/simulate-fix`, {})).statusCode).toBe(404);
  });
  it('avança vários dias sem quebrar a agenda', async () => {
    for (const back of [10, 60]) {
      await db.query('UPDATE monitor_state SET simulated_through = simulated_through - $2::int WHERE organization_id = $1', [orgB.organizationId, back]);
      await tick();
      const cars = await db.query("SELECT vehicle_id FROM reservations WHERE organization_id = $1 AND status = 'picked_up' GROUP BY 1 HAVING count(*) > 1", [orgB.organizationId]);
      expect(cars).toEqual([]);
    }
  });
  it('dado real nunca aparece junto do simulado, nem se liga a ele', async () => {
    const [real] = await db.query<{ id: string }>(`INSERT INTO vehicles (organization_id, source, code, plate, make, model, year, category, color, odometer_miles, weekly_rate_cents, next_service_miles, next_service_date)
      VALUES ($1, 'rental_platform', 'REAL-1', 'REAL', 'Toyota', 'Corolla', 2024, 'LE', 'x', 1, 1, 0, '2020-01-01') RETURNING id`, [orgA.organizationId]);
    await tick();
    expect((await get('owner', '/api/fleet')).body).not.toContain('REAL');
    expect((await tasks()).some((t) => t.title.includes('REAL'))).toBe(false);
    await expect(db.query("INSERT INTO reservations (organization_id, source, code, vehicle_id, customer_id, start_date, end_date, total_cents) SELECT $1, 'demo', 'X', $2, id, now(), now(), 1 FROM customers WHERE organization_id = $1 LIMIT 1", [orgA.organizationId, real!.id])).rejects.toThrow(/foreign key/);
  });
});

describe('controle do diretor', () => {
  it('cobrança é semanal, no mesmo dia da semana da retirada, e soma o total', async () => {
    const bad = await db.query(`SELECT r.code FROM reservations r JOIN payments p ON p.reservation_id = r.id JOIN vehicles v ON v.id = r.vehicle_id WHERE r.source = 'demo'
      GROUP BY r.id, r.code, v.weekly_rate_cents HAVING bool_or((p.due_date - r.start_date) % 7 <> 0) OR sum(p.amount_cents) <> r.total_cents OR min(p.amount_cents) <> v.weekly_rate_cents`);
    expect(bad).toEqual([]);
  });
  it('desligar a demo esconde tudo que é inventado, e religar traz de volta', async () => {
    const before = (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>().data;
    expect((await post('manager', '/api/settings/demo', { enabled: false })).statusCode).toBe(403);
    expect((await post('owner', '/api/settings/demo', { enabled: false })).statusCode).toBe(204);
    await tick();
    const off = (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>();
    expect(off.source).toBe('rental_platform');
    expect(off.data).toMatchObject({ connected: false, summary: null, board: null, telemetry: null, finance: null, overdue: null, payouts: null, approvals: [], tasks: [] });
    expect((await get('owner', '/api/notifications')).json()).toEqual([]);
    expect((await get('owner', '/api/agents')).json<Agent[]>().every((a) => a.openTasks === 0)).toBe(true);
    expect((await get('owner', '/api/fleet')).statusCode).toBe(503);
    expect((await post('owner', '/api/simulation/events', { event: 'late_return' })).statusCode).toBe(409);
    await post('owner', '/api/settings/demo', { enabled: true });
    const back = (await get('owner', '/api/dashboard')).json<Sourced<Dashboard>>().data;
    expect(back.tasks!.length).toBe(before.tasks!.length);
  });
  it('define as permissões dos agentes, menos as que sempre pedem aprovação', async () => {
    const emily = (await get('owner', '/api/agents')).json<Agent[]>().find((a) => a.name === 'Emily')!;
    const mode = async (key: string) => (await get('owner', '/api/agents')).json<Agent[]>().find((a) => a.id === emily.id)!.permissions.find((p) => p.key === key)?.mode;
    const set = (key: string, value: string, who = 'owner') => post(who, `/api/agents/${emily.id}/permissions`, { key, mode: value });
    expect([await mode('finance.read'), await mode('finance.remind'), await mode('finance.refund')]).toEqual(['auto', 'ask', 'ask']);
    expect((await set('finance.remind', 'auto')).statusCode).toBe(204);
    expect((await set('finance.refund', 'auto')).json().error.code).toBe('mode_not_allowed');
    expect((await set('finance.refund', 'off')).statusCode).toBe(204);
    expect((await set('pricing.write', 'ask')).statusCode).toBe(404); // não é da Emily
    expect((await set('finance.remind', 'off', 'manager')).statusCode).toBe(403);
    expect((await set('finance.remind', 'off', 'stranger')).statusCode).toBe(404);
    await expect(db.query("UPDATE agent_permissions SET mode = 'auto' WHERE permission = 'finance.refund'")).rejects.toThrow(/always_ask/);
    await syncAllAgents(db);
    expect([await mode('finance.remind'), await mode('finance.refund')]).toEqual(['auto', 'off']); // atualizar não desfaz a escolha
  });
});

describe('acesso do dono, sem senha', () => {
  const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0]!;
  const activate = (code: string, ip = '10.1.0.1') => app.inject({ method: 'POST', url: '/api/activate', payload: { code }, remoteAddress: ip, headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' } });

  it('código ativa um aparelho uma única vez, com acesso total', async () => {
    expect((await post('manager', '/api/owner/code', { name: 'Dono' })).statusCode).toBe(403);
    expect((await post('owner', '/api/owner/code', {})).statusCode).toBe(400); // na primeira vez precisa do nome
    const { code } = (await post('owner', '/api/owner/code', { name: 'Dono' })).json();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(JSON.stringify(await db.query('SELECT * FROM activation_codes'))).not.toContain(code.replace('-', ''));
    expect((await activate('AAAA-AAAA')).json().error.code).toBe('invalid_code');
    const ok = await activate(code.toLowerCase().replace('-', ' '));
    expect(ok.statusCode).toBe(204);
    expect(String(ok.headers['set-cookie'])).toMatch(/HttpOnly/);
    cookies.boss = cookieOf(ok);
    expect((await activate(code)).statusCode).toBe(401);
    const me = (await get('boss', '/api/me')).json();
    expect(me).toMatchObject({ viaDevice: true, role: 'Dono da empresa', user: { name: 'Dono', email: null } });
    expect(me.permissions.sort()).toEqual((await get('owner', '/api/me')).json().permissions.sort());
  });
  it('o dono aprova pedidos, e fica registrado que foi ele', async () => {
    const [approval] = (await get('boss', '/api/dashboard')).json<Sourced<Dashboard>>().data.approvals!;
    expect((await post('boss', `/api/approvals/${approval!.id}/decision`, { decision: 'approved' })).statusCode).toBe(204);
    expect((await get('owner', '/api/audit-logs')).json()[0]).toMatchObject({ action: 'approval.approved', actorName: 'Dono' });
  });
  it('código novo cancela o anterior, e código vencido não vale', async () => {
    const first = (await post('owner', '/api/owner/code', {})).json().code;
    const second = (await post('owner', '/api/owner/code', {})).json().code;
    expect((await activate(first, '10.1.0.2')).statusCode).toBe(401);
    await db.query("UPDATE activation_codes SET expires_at = now() - interval '1 second'");
    expect((await activate(second, '10.1.0.2')).statusCode).toBe(401);
  });
  it('limita tentativas de adivinhar o código', async () => {
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await activate('ZZZZ-ZZZZ', '10.1.0.3')).statusCode);
    expect([codes[0], codes.at(-1)]).toEqual([401, 429]);
  });
  it('diretor entra no aparelho do dono e o entrega: a sessão do diretor acaba', async () => {
    cookies.handed = await login('owner');
    const r = await post('handed', '/api/owner/this-device', {});
    expect(r.statusCode).toBe(204);
    expect((await get('handed', '/api/me')).statusCode).toBe(401);
    cookies.boss2 = String(([] as string[]).concat(r.headers['set-cookie'] as never).at(-1)).split(';')[0]!;
    expect((await get('boss2', '/api/me')).json().role).toBe('Dono da empresa');
    expect((await post('boss2', '/api/owner/this-device', {})).statusCode).toBe(409);
  });
  it('remover um aparelho corta o acesso na hora, sem afetar o outro', async () => {
    const { owner } = (await get('boss2', '/api/settings')).json();
    expect(owner.devices.map((d: { name: string; current: boolean }) => [d.name, d.current])).toEqual([['iPhone', false], ['Aparelho', true]]);
    expect(JSON.stringify(owner)).not.toContain('hash');
    expect((await app.inject({ method: 'DELETE', url: `/api/owner/devices/${owner.devices[0].id}`, headers: { cookie: cookies.stranger! } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/owner/devices/${owner.devices[0].id}`, headers: { cookie: cookies.owner! } })).statusCode).toBe(204);
    expect((await get('boss', '/api/me')).statusCode).toBe(401);
    expect((await get('boss2', '/api/me')).statusCode).toBe(200);
  });
  it('usar o aparelho adia o vencimento', async () => {
    await db.query("UPDATE sessions SET expires_at = now() + interval '1 day' WHERE device_name IS NOT NULL");
    await get('boss2', '/api/me');
    expect(await db.query("SELECT 1 FROM sessions WHERE device_name IS NOT NULL AND expires_at > now() + interval '179 days'")).toHaveLength(1);
  });
  it('dono sem senha não entra pela tela de login', async () => {
    await db.query("UPDATE users SET email = 'dono@test.local' WHERE name = 'Dono'");
    for (const password of ['', 'null', 'x']) expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'dono@test.local', password }, remoteAddress: '10.1.0.4' })).statusCode).toBeGreaterThanOrEqual(400);
  });
});

describe('login do diretor', () => {
  const change = (body: object, cookie = cookies.owner!) => app.inject({ method: 'PATCH', url: '/api/me/account', payload: body, headers: { cookie } });
  it('troca nome, e-mail e senha, sempre com a senha atual', async () => {
    const base = { name: 'Silas', email: 'novo@test.local', current: PASSWORD };
    expect((await change({ ...base, current: 'errada' })).json().error.code).toBe('wrong_password');
    expect((await change({ ...base, email: 'MANAGER@test.local' })).json().error.code).toBe('email_in_use');
    expect((await change({ ...base, next: 'curta' })).statusCode).toBe(400);
    expect((await change({ ...base, next: '' })).statusCode).toBe(204);
    expect((await get('owner', '/api/me')).json().user).toMatchObject({ name: 'Silas', email: 'novo@test.local' });
    const old = cookies.owner!;
    const r = await change({ ...base, next: 'outra-senha-bem-longa' });
    cookies.owner = String(r.headers['set-cookie']).split(';')[0]!;
    expect((await app.inject({ url: '/api/me', headers: { cookie: old } })).statusCode).toBe(401);
    expect((await get('owner', '/api/me')).statusCode).toBe(200);
    expect((await change({ ...base, email: 'owner@test.local', current: 'outra-senha-bem-longa', next: PASSWORD })).statusCode).toBe(204);
    cookies.owner = await login('owner');
  });
  it('primeiro acesso cria o diretor uma vez, e nunca em produção nem pela rede', async () => {
    const fresh = await openDatabase('pglite://memory');
    await migrate(fresh);
    const { organizationId } = await seedDemo(fresh);
    const body = { name: 'Silas', email: 'silas@test.local', password: PASSWORD };
    for (const closed of [{ ...config, env: 'production' as const }, { ...config, lanOrigins: ['http://192.168.0.2:5173'] }]) {
      const a = await buildApp(closed, fresh);
      expect((await a.inject('/api/setup')).json()).toMatchObject({ needed: false });
      expect((await a.inject({ method: 'POST', url: '/api/setup', payload: body })).statusCode).toBe(409);
      await a.close();
    }
    const a = await buildApp(config, fresh);
    const setup = () => a.inject({ method: 'POST', url: '/api/setup', payload: body });
    expect((await a.inject('/api/setup')).json()).toMatchObject({ needed: true });
    expect((await Promise.all([setup(), setup()])).map((r) => r.statusCode).sort()).toEqual([204, 409]);
    expect((await a.inject('/api/setup')).json()).toMatchObject({ needed: false });
    // esqueci a senha: o mesmo usuário recebe login novo, sem duplicar
    await fresh.query('UPDATE users SET password_hash = NULL');
    expect((await a.inject({ method: 'POST', url: '/api/setup', payload: { ...body, email: 'outro@test.local' } })).statusCode).toBe(204);
    expect(await fresh.query('SELECT count(*)::int AS n FROM organization_members WHERE organization_id = $1', [organizationId])).toEqual([{ n: 1 }]);
    await a.close();
    await fresh.close();
  });
});

describe('recuperação de senha por e-mail', () => {
  let ip = 0;
  const call = (path: string, payload: object) => app.inject({ method: 'POST', url: `/api/auth/recovery${path}`, payload, remoteAddress: `10.2.0.${++ip}` });
  const ask = async (email = 'viewer@test.local') => {
    const before = sent.length;
    expect((await call('', { email })).statusCode).toBe(204);
    await expect.poll(() => sent.length, { timeout: 5000 }).toBe(before + 1);
    return /\n(\d{6})\n/.exec(sent.at(-1)!.text)![1]!;
  };
  const check = (code: string, email = 'viewer@test.local') => call('/code', { email, code });
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');
  const clear = () => db.query('DELETE FROM password_resets');
  beforeEach(clear);

  it('envia o código, confere e só então troca a senha', async () => {
    const code = await ask('VIEWER@test.local');
    expect(sent.at(-1)!.to).toBe('viewer@test.local');
    expect(JSON.stringify(await db.query('SELECT * FROM password_resets'))).not.toContain(code);
    expect((await call('/password', { token: code, password: 'nova-senha-bem-longa' })).statusCode).toBe(400);
    const { token } = (await check(` ${code} `)).json();
    expect((await check(code)).statusCode).toBe(400); // código de uso único
    expect((await call('/password', { token, password: 'curta' })).statusCode).toBe(400);
    const old = cookies.viewer!;
    const r = await call('/password', { token, password: 'nova-senha-bem-longa' });
    expect(r.statusCode).toBe(204);
    expect((await app.inject({ url: '/api/me', headers: { cookie: old } })).statusCode).toBe(401);
    cookies.viewer = String(r.headers['set-cookie']).split(';')[0]!;
    expect((await get('viewer', '/api/me')).statusCode).toBe(200);
    expect((await call('/password', { token, password: 'outra-senha-bem-longa' })).json().error.code).toBe('recovery_expired');
    await login('viewer', 'nova-senha-bem-longa');
    await expect.poll(() => sent.at(-1)!.subject).toBe('Sua senha foi alterada');
    expect(JSON.stringify(await db.query("SELECT * FROM audit_logs WHERE action LIKE 'auth.recovery%'"))).not.toMatch(new RegExp(`"${code}"|${token}`));
  });
  it('responde igual para e-mail sem login, bloqueado ou sem senha, e não envia nada', async () => {
    await db.query("UPDATE users SET is_active = false WHERE email = 'manager@test.local'");
    const before = sent.length;
    for (const email of ['ninguem@test.local', 'manager@test.local', 'dono@test.local']) {
      const r = await call('', { email });
      expect([r.statusCode, r.body]).toEqual([204, '']);
      expect((await check('123456', email)).json().error.code).toBe('invalid_recovery_code');
    }
    await new Promise((ok) => setTimeout(ok, 500));
    expect(sent.length).toBe(before);
    await db.query("UPDATE users SET is_active = true WHERE email = 'manager@test.local'");
  });
  it('trava depois de 5 erros, mesmo com pedidos simultâneos', async () => {
    const code = await ask();
    await Promise.all(Array.from({ length: 8 }, () => check(wrong(code))));
    expect((await check(code)).statusCode).toBe(400);
  });
  it('só o último código vale, e ele vence', async () => {
    const first = await ask();
    const second = await ask();
    if (first !== second) expect((await check(first)).statusCode).toBe(400);
    await db.query("UPDATE password_resets SET expires_at = now() - interval '1 second'");
    expect((await check(second)).statusCode).toBe(400);
  });
  it('envia no máximo 5 códigos por hora', async () => {
    for (let i = 0; i < 5; i++) await ask();
    const before = sent.length;
    expect((await call('', { email: 'viewer@test.local' })).statusCode).toBe(204);
    await new Promise((ok) => setTimeout(ok, 500));
    expect(sent.length).toBe(before);
  });
  it('trocar a senha em Configurações cancela a recuperação em andamento', async () => {
    const { token } = (await check(await ask('owner@test.local'), 'owner@test.local')).json();
    const r = await app.inject({ method: 'PATCH', url: '/api/me/account', payload: { name: 'Silas', email: 'owner@test.local', current: PASSWORD }, headers: { cookie: cookies.owner! } });
    expect(r.statusCode).toBe(204);
    expect((await call('/password', { token, password: 'nova-senha-bem-longa' })).statusCode).toBe(400);
  });
  it('sem e-mail configurado, avisa em vez de fingir que enviou', async () => {
    const a = await buildApp(config, db);
    expect((await a.inject('/api/setup')).json().recovery).toBe(false);
    expect((await a.inject({ method: 'POST', url: '/api/auth/recovery', payload: { email: 'owner@test.local' } })).json().error.code).toBe('mail_not_configured');
    await a.close();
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
