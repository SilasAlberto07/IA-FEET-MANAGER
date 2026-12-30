import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT, type Database } from './client.ts';

const MIGRATIONS_DIR = join(PROJECT_ROOT, 'packages/database/migrations');

/** Aplica as migrações que faltam, em ordem. Uma migração já aplicada nunca pode ser editada. */
export async function migrate(db: Database): Promise<string[]> {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const applied: string[] = [];
  for (const name of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()) {
    // Normaliza a quebra de linha: o mesmo arquivo pode chegar com CRLF no Windows.
    const sql = readFileSync(join(MIGRATIONS_DIR, name), 'utf8').replace(/\r\n/g, '\n');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const ran = await db.transaction(async (tx) => {
      await tx.exec('LOCK TABLE schema_migrations IN EXCLUSIVE MODE'); // dois servidores migrando ao mesmo tempo
      const [previous] = await tx.query<{ checksum: string }>('SELECT checksum FROM schema_migrations WHERE name = $1', [name]);
      if (previous) {
        if (previous.checksum !== checksum) throw new Error(`A migração ${name} foi alterada depois de aplicada. Crie uma nova.`);
        return false;
      }
      await tx.exec(sql);
      await tx.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum]);
      return true;
    });
    if (ran) applied.push(name);
  }
  return applied;
}
