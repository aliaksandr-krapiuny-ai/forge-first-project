import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { lockDatabase } from './lock.ts';
import * as schema from './schema.ts';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** Opens PGlite in the given folder, or in memory when no folder is given. */
export async function openDatabase(dataDir?: string) {
  const unlock = dataDir ? lockDatabase(dataDir) : () => {};
  let client: PGlite;
  try {
    client = new PGlite(dataDir);
    await client.waitReady;
  } catch (error) {
    unlock();
    throw error;
  }
  return {
    client,
    db: drizzle(client, { schema }),
    close: async () => {
      await client.close();
      unlock();
    },
  };
}

export type Database = Awaited<ReturnType<typeof openDatabase>>;

export async function migrateDatabase(database: Database): Promise<void> {
  await migrate(database.db, { migrationsFolder: MIGRATIONS_DIR });
}
