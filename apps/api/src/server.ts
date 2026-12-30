import { writeSync } from 'node:fs';
import { openDatabase } from '@fleet/database';
import { buildApp } from './app.ts';
import { startMonitoring } from './services/monitor.ts';
import { loadConfig } from './config.ts';

try {
  const config = loadConfig();
  const db = await openDatabase(config.databaseUrl);
  const app = await buildApp(config, db);
  const stopMonitoring = await startMonitoring(db, (err, org) => app.log.error({ err, org }, 'vigilância falhou'));
  app.addHook('onClose', async () => { await stopMonitoring(); await db.close(); });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close().then(() => process.exit(0)));
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  // Escrita imediata: no Windows, console.error pode se perder antes do exit.
  writeSync(2, `Não foi possível iniciar: ${(error as Error).message}\n`);
  process.exit(1);
}
