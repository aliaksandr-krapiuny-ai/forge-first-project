import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp } from './app.ts';
import { loadConfig, readEnv, ROOT_DIR } from './config.ts';
import { migrateDatabase, openDatabase } from './db/client.ts';
import { createMailer } from './mail/index.ts';

const config = loadConfig(readEnv());

if (!existsSync(config.databaseDir)) {
  console.error(`No database in ${config.databaseDir}. Run "npm run setup" first.`);
  process.exit(1);
}

const database = await openDatabase(config.databaseDir);
// Covers an interrupted setup and migrations pulled since the last setup.
await migrateDatabase(database);
const gameDist = join(ROOT_DIR, 'apps', 'game', 'dist');
const app = await buildApp({
  database,
  mailer: createMailer(config),
  appUrl: config.appUrl,
  // In development the game is served by Vite, so there may be no build.
  staticDir: existsSync(gameDist) ? gameDist : undefined,
  logger: true,
});

await app.listen({ host: config.host, port: config.port });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await database.close();
    process.exit(0);
  });
}
