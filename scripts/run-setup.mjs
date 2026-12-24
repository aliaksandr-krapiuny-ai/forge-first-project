import { constants } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { loadConfig, readEnv } from '../apps/api/src/config.ts';
import { migrateDatabase, openDatabase } from '../apps/api/src/db/client.ts';

/** Creates .env and the database folder and applies migrations. Safe to run again. */
export async function runSetup(rootDir, processEnv = process.env, log = console.log) {
  try {
    await copyFile(join(rootDir, '.env.example'), join(rootDir, '.env'), constants.COPYFILE_EXCL);
    log('Created .env from .env.example.');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    log('Kept the existing .env.');
  }

  const { databaseDir, host, port } = loadConfig(readEnv(rootDir, processEnv), rootDir);

  await mkdir(databaseDir, { recursive: true });
  const database = await openDatabase(databaseDir);
  try {
    await migrateDatabase(database);
  } finally {
    await database.close();
  }

  log(`Database is ready in ${databaseDir}.`);
  log(`Setup finished. Run "npm start" and open http://${host}:${port}`);
}
