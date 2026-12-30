import { loadEnvironment, type AppEnv } from '@fleet/database';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(0).max(65535).default(3001),
  APP_ORIGIN: z.url(),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
});

export interface Config { env: AppEnv; databaseUrl: string; host: string; port: number; origin: string; trustProxy: boolean }

/** Configuração errada impede o servidor de iniciar, em vez de falhar depois. */
export function parseConfig(env: AppEnv, source: NodeJS.ProcessEnv): Config {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Configuração inválida (${env}): ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  const v = parsed.data;
  if (env === 'production') {
    if (!/^postgres(ql)?:\/\//.test(v.DATABASE_URL)) throw new Error('Produção exige PostgreSQL em DATABASE_URL.');
    if (!v.APP_ORIGIN.startsWith('https://')) throw new Error('Produção exige APP_ORIGIN com https.');
  }
  return {
    env, databaseUrl: v.DATABASE_URL, host: v.API_HOST, port: v.API_PORT,
    origin: new URL(v.APP_ORIGIN).origin, trustProxy: v.TRUST_PROXY === 'true',
  };
}

export const loadConfig = (): Config => parseConfig(loadEnvironment(), process.env);
