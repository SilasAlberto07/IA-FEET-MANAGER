/** Prepara o ambiente de desenvolvimento: cria .env.development, o banco e os dados demo. */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pgliteFolder, PROJECT_ROOT } from '@fleet/database';

const file = join(PROJECT_ROOT, '.env.development');
if (!existsSync(file)) {
  writeFileSync(file, readFileSync(`${file}.example`, 'utf8'), { mode: 0o600 });
  console.log('Arquivo .env.development criado.');
}
/** Roda em outro processo, para uma falha do banco não atrapalhar a próxima tentativa. */
function database(command: 'seed' | 'check', url?: string) {
  const result = spawnSync(`npm run -s db:${command}`, {
    cwd: PROJECT_ROOT, shell: true, encoding: 'utf8', env: url ? { ...process.env, DATABASE_URL: url } : process.env,
  });
  return { ok: result.status === 0, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}

const settings = readFileSync(file, 'utf8');
const current = /^DATABASE_URL=(.*)$/m.exec(settings)?.[1]?.trim() ?? '';
let attempt = database('seed');
if (!attempt.ok && current.startsWith('pglite://') && current !== 'pglite://local') {
  console.log(attempt.output);
  console.log('Tentando guardar o banco fora da pasta do projeto...');
  attempt = database('seed', 'pglite://local');
  if (attempt.ok) writeFileSync(file, settings.replace(/^DATABASE_URL=.*$/m, 'DATABASE_URL=pglite://local'), { mode: 0o600 });
}
console.log(attempt.output);

// Banco funcionando, mas em pasta do OneDrive: copia para fora dela e passa a usar a cópia. O original fica onde está.
const folder = pgliteFolder(current);
const outside = pgliteFolder('pglite://local');
if (attempt.ok && /^DATABASE_URL=pglite:\/\/(?!local)/m.test(readFileSync(file, 'utf8')) && /onedrive/i.test(folder) && !existsSync(outside)) {
  cpSync(folder, outside, { recursive: true });
  if (database('check', 'pglite://local').ok) {
    writeFileSync(file, settings.replace(/^DATABASE_URL=.*$/m, 'DATABASE_URL=pglite://local'), { mode: 0o600 });
    console.log(`Banco copiado para fora do OneDrive: ${outside}`);
  } else {
    rmSync(outside, { recursive: true, force: true });
  }
}
if (!attempt.ok) {
  const memory = database('check', 'pglite://memory');
  console.error(`
O setup NÃO terminou. Copie tudo isto e envie ao Claude:
Node ${process.version}, ${process.platform} ${process.arch}
Projeto: ${PROJECT_ROOT}
Banco em memória: ${memory.ok ? 'funciona (o problema é gravar no disco)' : `também falha: ${memory.output}`}`);
  process.exit(1);
}

console.log('\nPronto. Para ligar: npm run dev. Na primeira vez, a tela pede para criar o seu login.\n');
