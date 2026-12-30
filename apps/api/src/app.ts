import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { DisabledOrchestrator, type AgentOrchestrator } from '@fleet/agents';
import { PROJECT_ROOT, type Database } from '@fleet/database';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.ts';
import { AppError, registerErrorHandling } from './errors.ts';
import { accessRoutes } from './routes/access.ts';
import { authRoutes } from './routes/auth.ts';
import { operationsRoutes } from './routes/operations.ts';
import { platformRoutes } from './routes/platform.ts';
import { recoveryRoutes } from './routes/recovery.ts';
import { registerSecurity } from './security.ts';
import { createMailer, type Mailer } from './services/mailer.ts';

export interface RouteContext { app: FastifyInstance; db: Database; config: Config; orchestrator: AgentOrchestrator; mailer: Mailer | null }

export async function buildApp(config: Config, db: Database, orchestrator: AgentOrchestrator = new DisabledOrchestrator(), mailer = createMailer(config.smtp)) {
  const app = Fastify({
    logger: config.env === 'test' ? false : { level: config.env === 'production' ? 'info' : 'warn', redact: ['req.headers.cookie', 'req.headers.authorization'] },
    genReqId: () => randomUUID(),
    trustProxy: config.trustProxy,
    bodyLimit: 64 * 1024,
  });
  registerErrorHandling(app);
  await app.register(helmet);
  await app.register(cookie);
  // Folgado porque o escritório inteiro pode sair pelo mesmo IP. O login tem limite próprio, bem menor.
  await app.register(rateLimit, { global: true, max: 1200, timeWindow: '1 minute', allowList: (request) => !request.url.startsWith('/api') });
  registerSecurity(app, db, config);
  app.addHook('onSend', async (request, reply) => { if (request.url.startsWith('/api')) reply.header('cache-control', 'no-store'); });

  const context: RouteContext = { app, db, config, orchestrator, mailer };
  await authRoutes(context);
  accessRoutes(context);
  await recoveryRoutes(context);
  operationsRoutes(context);
  platformRoutes(context);

  // Em produção a própria API entrega o site compilado, no mesmo endereço.
  const site = join(PROJECT_ROOT, 'apps/web/dist');
  const servesSite = config.env === 'production' && existsSync(site);
  if (servesSite) await app.register(fastifyStatic, { root: site });
  app.setNotFoundHandler((request, reply) => {
    if (servesSite && request.method === 'GET' && !request.url.startsWith('/api')) return reply.sendFile('index.html');
    throw new AppError(404, 'not_found', 'Endereço não encontrado.');
  });
  return app;
}
