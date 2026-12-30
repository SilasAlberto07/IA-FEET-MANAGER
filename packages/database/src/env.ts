import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import { PROJECT_ROOT } from './client.ts';

export type AppEnv = 'development' | 'test' | 'production';

/** Lê só o arquivo do ambiente atual. Variáveis já definidas no sistema têm prioridade. */
export function loadEnvironment(): AppEnv {
  const env = process.env.NODE_ENV || 'development';
  if (env !== 'development' && env !== 'test' && env !== 'production') throw new Error(`NODE_ENV inválido: ${env}`);
  const file = join(PROJECT_ROOT, `.env.${env}`);
  if (existsSync(file)) loadEnvFile(file);
  return env;
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta a variável ${name}. Em desenvolvimento, rode "npm run setup".`);
  return value;
}
