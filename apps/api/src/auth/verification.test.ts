import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.ts';
import { type Database, migrateDatabase, openDatabase } from '../db/client.ts';
import { accounts, emailTokens } from '../db/schema.ts';
import { createMailer } from '../mail/index.ts';

const APP_URL = 'http://game.test:3000';
const DANA = {
  email: 'dana@example.com',
  password: 'tinsel-reindeer-42',
  displayName: 'Dana',
  confirmAge: true,
  acceptTerms: true,
};
const HOUR = 60 * 60 * 1000;

let database: Database;
let app: Awaited<ReturnType<typeof buildApp>>;
let root: string;
let mailDir: string;
let printed: string[];

async function start(dir: string) {
  const mailer = createMailer({ mailDir: dir }, (line) => printed.push(line));
  app = await buildApp({ database, mailer, appUrl: APP_URL });
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ff-mail-'));
  mailDir = join(root, 'mail');
  printed = [];
  database = await openDatabase();
  await migrateDatabase(database);
  await start(mailDir);
});

afterEach(async () => {
  vi.useRealTimers();
  await app.close();
  await database.close();
  await rm(root, { recursive: true, force: true });
});

const post = (url: string, body?: object, token?: string) =>
  app.inject({
    method: 'POST',
    url,
    payload: body,
    headers: { host: 'evil.example' },
    cookies: token ? { session: token } : {},
  });

async function register() {
  const response = await post('/api/auth/register', DANA);
  const session = response.cookies.find((cookie) => cookie.name === 'session')!.value;
  return { response, session };
}

const verify = (token?: string) => post('/api/auth/verify-email', token ? { token } : {});
const resend = (session: string) => post('/api/auth/resend-verification', undefined, session);

async function mails() {
  const names = await readdir(mailDir).catch(() => []);
  return Promise.all(names.sort().map((name) => readFile(join(mailDir, name), 'utf8')));
}

const linkTokens = async () =>
  (await mails()).map((mail) => /verify-email\?token=([\w-]+)/.exec(mail)![1]!);

const account = async () => (await database.db.select().from(accounts))[0]!;

/** Moves the clock of the API forward; timers stay real. */
function later(milliseconds: number) {
  const now = Date.now();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now + milliseconds);
}

describe('verification email', () => {
  it('is saved as one file on registration and its link is printed', async () => {
    const { response } = await register();
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      player: { verified: false },
      verificationEmailSent: true,
    });

    const [mail, ...others] = await mails();
    expect(others).toEqual([]);
    expect(await readdir(mailDir)).toEqual([expect.stringMatching(/\.eml$/)]);
    const [token] = await linkTokens();
    // The address of the link comes from configuration, not from the Host of the request.
    const link = `${APP_URL}/verify-email?token=${token}`;
    expect(mail).toContain('To: dana@example.com\r\n');
    expect(mail).toContain(link);
    expect(printed).toEqual([expect.stringContaining(link)]);

    const [row] = await database.db.select().from(emailTokens);
    expect(row!.tokenHash).toBe(createHash('sha256').update(token!).digest('hex'));
    expect(row!.expiresAt.getTime() - Date.now()).toBeGreaterThan(24 * HOUR - 60_000);
    expect(row!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(24 * HOUR);
    expect((await account()).verificationResentAt).toBeNull();
  });

  it('does not fail the registration when it cannot be written', async () => {
    await app.close();
    await writeFile(mailDir, 'a file where the folder should be');
    await start(mailDir);
    const { response } = await register();
    expect(response.statusCode).toBe(201);
    expect(response.json().verificationEmailSent).toBe(false);
    expect(printed).toEqual([]);
  });
});

describe('verify email', () => {
  it('verifies the Account once, without a session', async () => {
    const { session } = await register();
    const [token] = await linkTokens();
    expect((await verify(token)).statusCode).toBe(204);
    expect((await account()).verified).toBe(true);
    const me = await app.inject({ url: '/api/auth/me', cookies: { session } });
    expect(me.json().player.verified).toBe(true);

    const again = await verify(token);
    expect(again.statusCode).toBe(400);
    expect(again.json()).toEqual({ error: 'link_invalid' });
  });

  it('deletes the other links of the Account', async () => {
    const { session } = await register();
    await resend(session);
    const [first, second] = await linkTokens();
    expect((await verify(first)).statusCode).toBe(204);
    expect((await verify(second)).statusCode).toBe(400);
    expect(await database.db.select().from(emailTokens)).toEqual([]);
  });

  it('lets one of two requests with the same token succeed', async () => {
    await register();
    const [token] = await linkTokens();
    const responses = await Promise.all([verify(token), verify(token)]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([204, 400]);
  });

  it('accepts a link just before 24 hours and refuses it after', async () => {
    await register();
    const [token] = await linkTokens();
    later(24 * HOUR + 1000);
    expect((await verify(token)).json()).toEqual({ error: 'link_invalid' });
    expect((await account()).verified).toBe(false);
    vi.useRealTimers();
    later(24 * HOUR - 60_000);
    expect((await verify(token)).statusCode).toBe(204);
  });

  it.each([undefined, 'unknown', 'x'.repeat(500)])('refuses the token %#', async (token) => {
    await register();
    expect((await verify(token)).json()).toEqual({ error: 'link_invalid' });
  });

  it('does not verify on a GET request', async () => {
    await register();
    const [token] = await linkTokens();
    await app.inject(`/api/auth/verify-email?token=${token}`);
    await app.inject(`/verify-email?token=${token}`);
    expect((await account()).verified).toBe(false);
  });
});

describe('resend', () => {
  it('needs a session', async () => {
    expect((await post('/api/auth/resend-verification')).statusCode).toBe(401);
  });

  it('sends a new link, then none for 60 seconds', async () => {
    const { session } = await register();
    // A clock that stands still, so that a slow machine does not change the seconds left.
    later(0);
    // The registration email starts no cooldown.
    const sent = await resend(session);
    expect(sent.json()).toEqual({ verified: false, retryAfterSeconds: 60 });
    expect(await mails()).toHaveLength(2);

    vi.setSystemTime(Date.now() + 20_000);
    const early = await resend(session);
    expect(early.statusCode).toBe(429);
    expect(early.json().error).toBe('resend_cooldown');
    expect(early.json().retryAfterSeconds).toBe(40);
    expect(await mails()).toHaveLength(2);

    vi.useRealTimers();
    later(61_000);
    expect((await resend(session)).statusCode).toBe(200);
    expect(await mails()).toHaveLength(3);
  });

  it('sends one email for requests made together', async () => {
    const { session } = await register();
    const responses = await Promise.all([resend(session), resend(session)]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 429]);
    expect(await mails()).toHaveLength(2);
  });

  it('releases the cooldown when the email cannot be written', async () => {
    const { session } = await register();
    await rm(mailDir, { recursive: true });
    await writeFile(mailDir, 'a file where the folder should be');
    const failed = await resend(session);
    expect(failed.statusCode).toBe(500);
    expect((await account()).verificationResentAt).toBeNull();

    await rm(mailDir);
    expect((await resend(session)).statusCode).toBe(200);
  });

  it('sends nothing to a verified Account', async () => {
    const { session } = await register();
    await database.db.update(accounts).set({ verified: true });
    const response = await resend(session);
    expect(response.json()).toEqual({ verified: true, retryAfterSeconds: 0 });
    expect(await mails()).toHaveLength(1);
  });
});
