import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SERVER = fileURLToPath(new URL('./server.ts', import.meta.url));

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ff-server-'));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address() as { port: number };
  probe.close();
  await once(probe, 'close');
  return port;
}

// Real environment variables win over any .env, so the game database is never opened.
const env = (port: number, databaseDir: string) => ({
  ...process.env,
  HOST: '127.0.0.1',
  PORT: String(port),
  DATABASE_DIR: databaseDir,
  MAIL_DIR: join(root, 'mail'),
});

describe('server', () => {
  it('starts and answers the health check', async () => {
    const databaseDir = join(root, 'db');
    await mkdir(databaseDir);
    const port = await freePort();
    const server = spawn(process.execPath, [SERVER], {
      env: env(port, databaseDir),
      stdio: 'ignore',
    });
    const exited = once(server, 'exit');
    try {
      await expect
        .poll(
          () => fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json(), () => null),
          { timeout: 45_000, interval: 200 },
        )
        .toEqual({ status: 'ok' });
    } finally {
      server.kill();
      await exited;
    }
  });

  it('exits with an error when there is no database', () => {
    const result = spawnSync(process.execPath, [SERVER], {
      env: env(3000, join(root, 'missing')),
      encoding: 'utf8',
      timeout: 45_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('npm run setup');
  });
});
