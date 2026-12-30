import { rmSync } from 'node:fs';
import { syncAllAgents } from './agents.ts';
import { openDatabase, pgliteFolder } from './client.ts';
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
      rmSync(pgliteFolder(url), { recursive: true, force: true });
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

    const added = await syncAllAgents(db);
    if (added) console.log(`Agentes cadastrados: ${added}`);

    if (command === 'check') return;
    if (command === 'seed' || command === 'reset') {
      if (env === 'production') throw new Error('Dados demo não podem ser criados em produção.');
      if (await hasOrganization(db)) return console.log('Já existe uma empresa cadastrada; nada foi alterado.');
      await seedDemo(db);
      console.log('Dados demo criados.');
    } else if (command === 'new-login') {
      // Quem tem o computador já tem o banco; por isso basta estar nele para refazer o login. Nunca em produção.
      if (env !== 'development') throw new Error('db:new-login só funciona em desenvolvimento.');
      await db.transaction(async (tx) => {
        const directors = "SELECT m.user_id FROM organization_members m JOIN roles r ON r.id = m.role_id AND r.key = 'director'";
        await tx.query(`UPDATE users SET password_hash = NULL WHERE id IN (${directors})`);
        await tx.query(`DELETE FROM sessions WHERE user_id IN (${directors})`);
      });
      console.log('Pronto. O sistema vai pedir um novo login de diretor. Nenhum dado foi apagado.');
    } else if (command === 'bootstrap') {
      if (await hasOrganization(db)) return console.log('Já existe uma empresa cadastrada; nada foi alterado.');
      await db.transaction((tx) => createOrganization(tx, requireEnv('BOOTSTRAP_ORG_NAME'), {
        name: requireEnv('BOOTSTRAP_OWNER_NAME'), email: requireEnv('BOOTSTRAP_OWNER_EMAIL'), password: requireEnv('BOOTSTRAP_OWNER_PASSWORD'),
      }));
      console.log('Empresa e proprietário criados. Apague agora as variáveis BOOTSTRAP_*.');
    } else if (command !== 'migrate') {
      throw new Error('Use: migrate | seed | reset | bootstrap | check | new-login');
    }
  } finally {
    await db.close();
  }
}

main().catch((error: Error) => { console.error(`Erro: ${error.message}`); process.exitCode = 1; });
