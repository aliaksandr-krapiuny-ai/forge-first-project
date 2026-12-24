import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../apps/api/src/db/client.ts';
import { nodeVersionError, REQUIRED_NODE_VERSION } from './check-node.mjs';
import { runSetup } from './run-setup.mjs';

// A throwaway copy of a fresh clone: the real .env and game database are never touched.
let root: string;
const silent = () => {};
// Creating a database on disk takes many seconds, and over a minute on a very busy machine.
const DISK_TIMEOUT_MS = 180_000;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ff-setup-'));
  await copyFile(new URL('../.env.example', import.meta.url), join(root, '.env.example'));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('setup', () => {
  it('creates .env and the database folder, applies migrations, and is safe to rerun', async () => {
    await runSetup(root, {}, silent);
    expect((await stat(join(root, 'data', 'db'))).isDirectory()).toBe(true);

    const env = join(root, '.env');
    const edited = `${await readFile(env, 'utf8')}\nKEEP_ME=1\n`;
    await writeFile(env, edited);
    let database = await openDatabase(join(root, 'data', 'db'));
    await database.client.query("insert into app_meta values ('kept', 'yes')");
    await database.close();

    await runSetup(root, {}, silent);

    expect(await readFile(env, 'utf8')).toBe(edited);
    database = await openDatabase(join(root, 'data', 'db'));
    const { rows } = await database.client.query('select * from app_meta');
    await database.close();
    expect(rows).toEqual([{ key: 'kept', value: 'yes' }]);
  }, DISK_TIMEOUT_MS);
});

describe('database folder', () => {
  it('cannot be opened twice, and a lock left by a dead process is ignored', async () => {
    const dir = join(root, 'locked');
    const first = await openDatabase(dir);
    await expect(openDatabase(dir)).rejects.toThrow('in use');
    await first.close();

    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    await writeFile(`${dir}.lock`, String(dead));
    const second = await openDatabase(dir);
    await second.close();
  }, DISK_TIMEOUT_MS);
});

describe('Node.js version', () => {
  it('accepts only the pinned version', () => {
    expect(nodeVersionError(REQUIRED_NODE_VERSION)).toBeNull();
    expect(nodeVersionError('24.18.0')).toContain('24.19.0');
  });

  // setup.mjs checks on import; check-node.mjs is run directly by `start` and `dev`.
  it.each(['setup.mjs', 'check-node.mjs'])('%s exits with an error on another version', (script) => {
    const fakeVersion =
      "data:text/javascript,Object.defineProperty(process,'versions',{value:{...process.versions,node:'22.0.0'}})";
    const result = spawnSync(
      process.execPath,
      ['--import', fakeVersion, fileURLToPath(new URL(script, import.meta.url))],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('24.19.0');
    expect(result.stdout).toBe('');
  });

  it('matches .nvmrc and package.json', async () => {
    const nvmrc = await readFile(new URL('../.nvmrc', import.meta.url), 'utf8');
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    expect(nvmrc.trim()).toBe(REQUIRED_NODE_VERSION);
    expect(pkg.engines.node).toBe(REQUIRED_NODE_VERSION);
  });
});
