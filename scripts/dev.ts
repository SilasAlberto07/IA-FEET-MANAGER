/**
 * Liga o sistema no computador: banco, servidor e telas, nesta ordem e em um só processo.
 * Se algo falhar, diz em qual etapa. O mesmo texto fica em ultimo-inicio.log.
 */
import { appendFileSync, writeFileSync, writeSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { openDatabase, PROJECT_ROOT } from '@fleet/database';
import { createServer } from 'vite';
import { buildApp } from '../apps/api/src/app.ts';
import { startMonitoring } from '../apps/api/src/services/monitor.ts';
import { loadConfig } from '../apps/api/src/config.ts';

const LOG = join(PROJECT_ROOT, 'ultimo-inicio.log');
writeFileSync(LOG, `Node ${process.version}, ${process.platform} ${process.arch}\n`);
/** Escrita imediata: no Windows, console.error pode se perder quando o programa fecha logo depois. */
function say(text: string) {
  writeSync(1, `${text}\n`);
  try { appendFileSync(LOG, `${new Date().toISOString()} ${text}\n`); } catch { /* o log é só apoio */ }
}

let step = '';
let slow: NodeJS.Timeout | undefined;
function begin(name: string) {
  step = name;
  say(`- ${name}...`);
  clearTimeout(slow);
  slow = setTimeout(() => say(`  Ainda em "${name}" depois de 30 segundos. Pode ser o antivírus.`), 30_000);
}
function fail(error: unknown): never {
  const e = error as NodeJS.ErrnoException;
  say(`\nNÃO LIGOU. Etapa: ${step}\nMotivo: ${e?.stack ?? String(error)}`);
  process.exit(1);
}
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
process.on('exit', (code) => { if (code && !step) say(`Encerrado com código ${code}.`); });

begin('Lendo a configuração');
const config = loadConfig();
if (config.env !== 'development') throw new Error('Este comando é só para desenvolvimento.');

/** Endereços deste computador no Wi-Fi ou cabo, sem os adaptadores virtuais. */
const lan = process.env.FLEET_LAN === '1'
  ? Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|virtual|vmware|docker|wsl|tailscale|zerotier|hamachi|bluetooth|loopback/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((n) => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
    .map((n) => `http://${n.address}:5173`)
  : [];
if (process.env.FLEET_LAN === '1' && lan.length === 0) throw new Error('Este computador não está em nenhuma rede. Conecte ao mesmo Wi-Fi do celular.');
config.lanOrigins = lan;

begin('Abrindo o banco');
const db = await openDatabase(config.databaseUrl);

begin('Atualizando a simulação e a vigilância');
const stopMonitoring = await startMonitoring(db, (error) => say(`  Vigilância falhou: ${(error as Error)?.stack ?? String(error)}`));

begin('Ligando o servidor');
const app = await buildApp(config, db);
app.addHook('onClose', async () => { await stopMonitoring(); await db.close(); });
await app.listen({ host: '127.0.0.1', port: config.port }).catch(async (error: NodeJS.ErrnoException) => {
  // Porta ocupada ou reservada pelo Windows: usa qualquer outra livre. As telas recebem o número certo.
  if (error.code !== 'EADDRINUSE' && error.code !== 'EACCES') throw error;
  say(`  Porta ${config.port} indisponível (${error.code}). Usando outra.`);
  await app.listen({ host: '127.0.0.1', port: 0 });
});
const address = app.server.address();
const api = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : config.port}`;

begin('Conferindo o servidor');
const health = await fetch(`${api}/api/health`);
if (!health.ok) throw new Error(`O servidor respondeu ${health.status}.`);

begin('Ligando as telas');
const web = await createServer({
  root: join(PROJECT_ROOT, 'apps/web'),
  logLevel: 'warn',
  server: { host: lan.length ? '0.0.0.0' : 'localhost', proxy: { '/api': api }, open: process.env.FLEET_OPEN === '1' },
});
await web.listen().catch((error: Error) => {
  if (/already in use/i.test(error.message)) throw new Error('O sistema já está aberto em outra janela. Feche a outra e tente de novo.');
  throw error;
});

clearTimeout(slow);
if (lan.length) say(`\nNo celular, no mesmo Wi-Fi, abra:\n${lan.map((u) => `   ${u}`).join('\n')}\nQuem estiver nesta rede consegue ver a tela de login. Feche a janela quando terminar.`);
say(`\nSistema ligado: ${config.origin}\nNão feche esta janela. Para desligar, aperte Ctrl + C.`);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.once(signal, () => { void Promise.allSettled([web.close(), app.close()]).then(() => process.exit(0)); });
}
