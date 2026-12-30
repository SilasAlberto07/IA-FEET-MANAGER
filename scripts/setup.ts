/** Prepara o ambiente de desenvolvimento: cria .env.development, o banco e os dados demo. */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT } from '@fleet/database';

const file = join(PROJECT_ROOT, '.env.development');
if (!existsSync(file)) {
  const password = randomBytes(12).toString('base64url');
  writeFileSync(file, readFileSync(`${file}.example`, 'utf8').replace(/^SEED_PASSWORD=.*$/m, `SEED_PASSWORD=${password}`), { mode: 0o600 });
  console.log('Arquivo .env.development criado.');
}
const result = spawnSync('npm run db:seed', { cwd: PROJECT_ROOT, stdio: 'inherit', shell: true });
if (result.status !== 0) process.exit(result.status ?? 1);

const read = (key: string) => new RegExp(`^${key}=(.*)$`, 'm').exec(readFileSync(file, 'utf8'))?.[1]?.trim();
console.log(`
Pronto. Agora rode:  npm run dev
Abra:                http://localhost:5173
Proprietário:        ${read('SEED_OWNER_EMAIL')}
Só consulta:         ${read('SEED_VIEWER_EMAIL')}
Senha (as duas):     ${read('SEED_PASSWORD')}
A senha fica guardada em .env.development, só neste computador.
`);
