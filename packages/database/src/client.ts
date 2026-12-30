import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import pg from 'pg';

export type Row = Record<string, unknown>;

/** Executa SQL sempre com parâmetros ($1, $2...). Nunca monte SQL juntando texto do usuário. */
export interface Queryable {
  query<T extends object = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Vários comandos de uma vez, sem parâmetros. Só para migrações. */
  exec(sql: string): Promise<void>;
}
export interface Database extends Queryable {
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * Pasta do banco embutido. "pglite://local" fica fora do projeto de propósito:
 * OneDrive e programas parecidos travam os arquivos do banco enquanto sincronizam.
 */
export function pgliteFolder(url: string): string {
  const target = url.slice('pglite://'.length);
  if (target === 'local') return join(process.env.LOCALAPPDATA ?? join(homedir(), '.local', 'share'), 'ai-fleet-manager', 'dev');
  return resolve(PROJECT_ROOT, target);
}

/** pglite://memory | pglite://local | pglite://<pasta> | postgres://... */
export async function openDatabase(url: string): Promise<Database> {
  if (url.startsWith('pglite://')) return openPglite(url === 'pglite://memory' ? undefined : pgliteFolder(url));
  if (/^postgres(ql)?:\/\//.test(url)) return openPostgres(url);
  throw new Error('DATABASE_URL deve começar com postgres:// ou pglite://');
}

function openPostgres(connectionString: string): Database {
  const pool = new pg.Pool({ connectionString, max: 10 });
  // Sem este ouvinte, uma conexão ociosa que cai derruba o processo inteiro.
  pool.on('error', (error) => console.error('Conexão ociosa com o banco caiu:', error.message));
  const wrap = (runner: pg.Pool | pg.PoolClient): Queryable => ({
    query: async <T extends object>(sql: string, params: unknown[] = []) => (await runner.query(sql, params)).rows as T[],
    exec: async (sql) => { await runner.query(sql); },
  });
  return {
    ...wrap(pool),
    async transaction(work) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query('BEGIN');
        const result = await work(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch((e: Error) => { broken = e; });
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

async function openPglite(dataDir: string | undefined): Promise<Database> {
  if (dataDir) mkdirSync(dirname(dataDir), { recursive: true });
  const lite = await PGlite.create(dataDir).catch((error: Error) => {
    throw new Error(`O banco embutido não abriu (${dataDir ?? 'memória'}): ${error.message}`);
  });
  const wrap = (runner: PGlite | Transaction): Queryable => ({
    query: async <T extends object>(sql: string, params: unknown[] = []) => (await runner.query<T>(sql, params)).rows,
    exec: async (sql) => { await runner.exec(sql); },
  });
  return {
    ...wrap(lite),
    transaction: (work) => lite.transaction((tx) => work(wrap(tx))),
    close: () => lite.close(),
  };
}
