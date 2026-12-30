import { openDatabase } from '@fleet/database';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';

try {
  const config = loadConfig();
  const db = await openDatabase(config.databaseUrl);
  const app = await buildApp(config, db);
  app.addHook('onClose', () => db.close());
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close().then(() => process.exit(0)));
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  console.error(`Não foi possível iniciar: ${(error as Error).message}`);
  process.exit(1);
}
