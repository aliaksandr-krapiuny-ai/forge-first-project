import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { devAppUrl, loadConfig, readEnv } from './config.ts';
import { type Database, migrateDatabase, openDatabase } from './db/client.ts';
import { appMeta } from './db/schema.ts';

const mail = { mailer: { send: async () => {} }, appUrl: 'http://localhost:3000' };

let database: Database;
let staticDir: string;
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  database = await openDatabase();
  await migrateDatabase(database);
  staticDir = await mkdtemp(join(tmpdir(), 'ff-static-'));
  await writeFile(join(staticDir, 'index.html'), '<title>game shell</title>');
  app = await buildApp({ database, staticDir, ...mail });
});

afterAll(async () => {
  await app.close();
  await database.close();
  await rm(staticDir, { recursive: true, force: true });
});

describe('test database', () => {
  it('lives in memory, not in a folder', () => {
    expect(database.client.dataDir).toBeUndefined();
  });

  it('has the first migration applied', async () => {
    expect(await database.db.select().from(appMeta)).toEqual([]);
  });
});

describe('API', () => {
  it('answers the health check', async () => {
    const response = await app.inject('/api/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it.each(['/', '/login?next=%2F'])('serves the game page at %s', async (url) => {
    const response = await app.inject(url);
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('game shell');
  });

  it.each(['/api', '/api/unknown', '/missing.js'])('answers 404 for %s', async (url) => {
    expect((await app.inject(url)).statusCode).toBe(404);
  });

  it('answers 404 for a request to a page that is not a GET', async () => {
    expect((await app.inject({ method: 'POST', url: '/login' })).statusCode).toBe(404);
  });

  it('fails the health check when the database is unusable', async () => {
    const closed = await openDatabase();
    await closed.close();
    const broken = await buildApp({ database: closed, ...mail });
    expect((await broken.inject('/api/health')).statusCode).toBe(500);
    await broken.close();
  });
});

describe('configuration', () => {
  it('lets environment variables override .env', async () => {
    await writeFile(join(staticDir, '.env'), 'HOST=localhost\nPORT=3000\n');
    expect(readEnv(staticDir, { PORT: '4000' })).toEqual({ HOST: 'localhost', PORT: '4000' });
  });

  it('names a missing setting', () => {
    expect(() => loadConfig({ HOST: 'localhost', PORT: '3000' })).toThrow('DATABASE_DIR');
  });

  const REQUIRED = { HOST: 'localhost', PORT: '3000', DATABASE_DIR: 'd' };

  it('has defaults for the mail settings, so that an older .env keeps working', () => {
    expect(loadConfig(REQUIRED, staticDir)).toMatchObject({
      mailDelivery: 'folder',
      mailDir: join(staticDir, 'data', 'mail'),
      appUrl: 'http://localhost:3000',
    });
    expect(loadConfig({ ...REQUIRED, APP_URL: 'https://game.example/' }).appUrl).toBe(
      'https://game.example',
    );
  });

  it.each([
    ['0.0.0.0', 'http://localhost:3000'],
    ['::', 'http://localhost:3000'],
    ['::1', 'http://[::1]:3000'],
  ])('builds a link address that opens for HOST=%s', (HOST, appUrl) => {
    expect(loadConfig({ ...REQUIRED, HOST }).appUrl).toBe(appUrl);
  });

  it('leads links to the Vite port in development, unless APP_URL says otherwise', () => {
    expect(devAppUrl({ HOST: 'localhost', PORT: '3000' })).toBe('http://localhost:5173');
    expect(devAppUrl({ HOST: 'localhost', DEV_PORT: '6000' })).toBe('http://localhost:6000');
    expect(devAppUrl({ APP_URL: 'http://game.test' })).toBe('http://game.test');
  });

  it.each([
    ['MAIL_DELIVERY', 'smtp'],
    ['APP_URL', 'localhost:3000'],
    ['APP_URL', 'http://localhost:3000/game'],
  ])('rejects %s=%s', (name, value) => {
    expect(() => loadConfig({ ...REQUIRED, [name]: value })).toThrow(name);
  });

  it('rejects a port that is not a number', () => {
    expect(() => loadConfig({ HOST: 'localhost', PORT: 'x', DATABASE_DIR: 'd' })).toThrow('PORT');
  });
});
