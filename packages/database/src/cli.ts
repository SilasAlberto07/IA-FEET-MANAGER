import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDatabase, PROJECT_ROOT } from './client.ts';
import { loadEnvironment, requireEnv } from './env.ts';
import { migrate } from './migrate.ts';
import { createOrganization, hasOrganization, seedDemo } from './seed.ts';

async function main() {
  const command = process.argv[2];
  const env = loadEnvironment();
  const url = requireEnv('DATABASE_URL');

  if (command === 'reset') {
    if (env !== 'development') throw new Error('db:reset só funciona em desenvolvimento.');
    if (url.startsWith('pglite://')) {
      rmSync(resolve(PROJECT_ROOT, url.slice('pglite://'.length)), { recursive: true, force: true });
    } else {
      if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw new Error('db:reset só apaga bancos no próprio computador.');
      const db = await openDatabase(url);
      await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      await db.close();
    }
    console.log('Banco apagado.');
  }

  const db = await openDatabase(url);
  try {
    const applied = await migrate(db);
    console.log(applied.length ? `Migrações aplicadas: ${applied.join(', ')}` : 'Banco já está atualizado.');

    if (command === 'seed' || command === 'reset') {
      if (env === 'production') throw new Error('Dados demo não podem ser criados em produção.');
      if (await hasOrganization(db)) return console.log('Já existe uma empresa cadastrada; nada foi alterado.');
      const password = requireEnv('SEED_PASSWORD');
      await seedDemo(db,
        { name: 'Silas', email: requireEnv('SEED_OWNER_EMAIL'), password },
        { name: 'Usuário de consulta', email: requireEnv('SEED_VIEWER_EMAIL'), password });
      console.log('Dados demo criados.');
    } else if (command === 'bootstrap') {
      if (await hasOrganization(db)) return console.log('Já existe uma empresa cadastrada; nada foi alterado.');
      await db.transaction((tx) => createOrganization(tx, requireEnv('BOOTSTRAP_ORG_NAME'), {
        name: requireEnv('BOOTSTRAP_OWNER_NAME'), email: requireEnv('BOOTSTRAP_OWNER_EMAIL'), password: requireEnv('BOOTSTRAP_OWNER_PASSWORD'),
      }));
      console.log('Empresa e proprietário criados. Apague agora as variáveis BOOTSTRAP_*.');
    } else if (command !== 'migrate') {
      throw new Error('Use: migrate | seed | reset | bootstrap');
    }
  } finally {
    await db.close();
  }
}

main().catch((error: Error) => { console.error(`Erro: ${error.message}`); process.exitCode = 1; });
