import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.ts';
import { type Database, migrateDatabase, openDatabase } from '../db/client.ts';
import { accounts, emailTokens, sessions } from '../db/schema.ts';
import { createMailer, type Mailer } from '../mail/index.ts';
import { verifyPassword } from './password.ts';

// Passes through, so that one test can act while a login is verifying its password.
vi.mock('./password.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./password.ts')>();
  return { ...actual, verifyPassword: vi.fn(actual.verifyPassword) };
});

const APP_URL = 'http://game.test:3000';
const DANA = {
  email: 'dana@example.com',
  password: 'tinsel-reindeer-42',
  displayName: 'Dana',
  confirmAge: true,
  acceptTerms: true,
};
const NEW_PASSWORD = 'sleigh-bells-77';
const MINUTE = 60 * 1000;
/** Mail is written after the answer; on a busy machine that can take over a second. */
const MAIL_WAIT = { timeout: 15_000 };

let database: Database;
let app: Awaited<ReturnType<typeof buildApp>>;
let root: string;
let mailDir: string;
/** Lines of the mailer's console output and of the request log. */
let printed: string[];
let logged: string[];

async function start(dir: string, wrap: (mailer: Mailer) => Mailer = (mailer) => mailer) {
  const mailer = wrap(createMailer({ mailDir: dir }, (line) => printed.push(line)));
  const logger = { stream: { write: (line: string) => void logged.push(line) } };
  app = await buildApp({ database, mailer, appUrl: APP_URL, logger });
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ff-reset-'));
  mailDir = join(root, 'mail');
  printed = [];
  logged = [];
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

const post = (url: string, body?: object, session?: string) =>
  app.inject({
    method: 'POST',
    url,
    payload: body,
    headers: { host: 'evil.example' },
    cookies: session ? { session } : {},
  });

const sessionOf = (response: Awaited<ReturnType<typeof post>>) =>
  response.cookies.find((cookie) => cookie.name === 'session')!.value;

const register = async () => sessionOf(await post('/api/auth/register', DANA));
const login = (password: string) => post('/api/auth/login', { email: DANA.email, password });
const me = (session: string) => app.inject({ url: '/api/auth/me', cookies: { session } });
const forgot = (email: string) => post('/api/auth/forgot-password', { email });
const check = (token?: string) => post('/api/auth/check-reset-link', token ? { token } : {});
const reset = (token: string | undefined, password = NEW_PASSWORD, session?: string) =>
  post('/api/auth/reset-password', { token, password }, session);

async function mails() {
  const names = await readdir(mailDir).catch(() => []);
  const eml = names.filter((name) => name.endsWith('.eml')).sort();
  return Promise.all(eml.map((name) => readFile(join(mailDir, name), 'utf8')));
}

const resetTokens = async () =>
  (await mails()).flatMap((mail) => /reset-password#token=([\w-]+)/.exec(mail)?.[1] ?? []);

/** Requests a link and waits for its email. */
async function requestLink(email = DANA.email) {
  const before = await resetTokens();
  expect((await forgot(email)).statusCode).toBe(204);
  return vi.waitFor(async () => {
    const added = (await resetTokens()).filter((token) => !before.includes(token));
    expect(added).toHaveLength(1);
    return added[0]!;
  }, MAIL_WAIT);
}

const account = async () => (await database.db.select().from(accounts))[0]!;
const resetRows = async () =>
  (await database.db.select().from(emailTokens)).filter((row) => row.purpose === 'reset');

function later(milliseconds: number) {
  const now = Date.now();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now + milliseconds);
}

const expectNotLogged = (token: string) => {
  expect(logged.join('')).not.toContain(token);
  expect(printed.join('\n')).not.toContain(token);
};

describe('forgot password', () => {
  it('sends one email with a link for 60 minutes, for an email of any case', async () => {
    await register();
    const token = await requestLink('  DANA@Example.com ');
    const mail = (await mails()).filter((text) => text.includes('reset-password'));
    expect(mail).toHaveLength(1);
    expect(mail[0]).toContain('To: dana@example.com\r\n');
    expect(mail[0]).toContain(`${APP_URL}/reset-password#token=${token}`);

    const [row] = await resetRows();
    expect(row!.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(row!.expiresAt.getTime() - Date.now()).toBeGreaterThan(59 * MINUTE);
    expect(row!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(60 * MINUTE);

    await vi.waitFor(
      () => expect(printed.join('\n')).toContain('Reset your password'),
      MAIL_WAIT,
    );
    expectNotLogged(token);
  });

  it('answers the same and does nothing for an unknown email', async () => {
    await register();
    const known = await forgot(DANA.email);
    const unknown = await forgot('nobody@example.com');
    expect([unknown.statusCode, unknown.body]).toEqual([known.statusCode, known.body]);
    await app.close(); // waits for the mail work
    expect(await resetRows()).toHaveLength(1);
    expect((await mails()).filter((mail) => mail.includes('nobody@'))).toEqual([]);
  });

  it('answers the same when the email cannot be written, and logs no token', async () => {
    await register();
    await app.close();
    await rm(mailDir, { recursive: true });
    await writeFile(mailDir, 'a file where the folder should be');
    await start(mailDir);
    const response = await forgot(DANA.email);
    expect([response.statusCode, response.body]).toEqual([204, '']);
    await app.close();
    expect(logged.some((line) => JSON.parse(line).level === 50)).toBe(true);
    expect(logged.join('')).not.toContain('reset-password#');
    expect(printed.join('\n')).not.toContain('reset-password#');
  });

  it('answers without waiting for the mail work', async () => {
    await register();
    await app.close();
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const send = vi.fn();
    await start(mailDir, (mailer) => ({
      send: async (message) => {
        send();
        await held;
        await mailer.send(message);
      },
    }));

    expect((await forgot(DANA.email)).statusCode).toBe(204);
    await vi.waitFor(() => expect(send).toHaveBeenCalled(), MAIL_WAIT);
    expect(await resetTokens()).toEqual([]);
    release();
    await app.close();
    expect(await resetTokens()).toHaveLength(1);
  });

  it.each([
    ['', 'email_required'],
    ['dana', 'email_invalid'],
  ])('refuses the email "%s"', async (email, code) => {
    const response = await forgot(email);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_input', fields: { email: code } });
  });

  it('refuses a request from another site', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password',
      payload: { email: DANA.email },
      headers: { origin: 'http://evil.example' },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('reset password', () => {
  it('is not used up by checking the link', async () => {
    await register();
    const token = await requestLink();
    expect((await check(token)).statusCode).toBe(204);
    expect((await check(token)).statusCode).toBe(204);
    expect((await account()).verified).toBe(false);
    expect((await reset(token)).statusCode).toBe(200);
  });

  it('sets the password, verifies, logs in and ends the other sessions', async () => {
    const first = await register();
    const second = sessionOf(await login(DANA.password));
    const token = await requestLink();

    const response = await reset(token, NEW_PASSWORD, second);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ player: { displayName: 'Dana', verified: true } });
    expect((await me(sessionOf(response))).statusCode).toBe(200);
    expect((await me(first)).statusCode).toBe(401);
    expect((await me(second)).statusCode).toBe(401);
    expect(await database.db.select().from(sessions)).toHaveLength(1);
    expect((await account()).verified).toBe(true);
    expect((await login(DANA.password)).statusCode).toBe(401);
    expect((await login(NEW_PASSWORD)).statusCode).toBe(200);
    expectNotLogged(token);
  });

  it('leaves other Accounts alone', async () => {
    await register();
    const other = { ...DANA, email: 'pavel@example.com', password: 'mistletoe-99-x', displayName: 'Pavel' };
    const session = sessionOf(await post('/api/auth/register', other));
    const mail = (await mails()).find((text) => text.includes(`To: ${other.email}`))!;
    const verifyToken = /verify-email\?token=([\w-]+)/.exec(mail)![1]!;
    const pendingReset = await requestLink(other.email);

    expect((await reset(await requestLink())).statusCode).toBe(200);

    expect((await me(session)).json().player).toMatchObject({ verified: false });
    expect((await post('/api/auth/login', other)).statusCode).toBe(200);
    expect((await check(pendingReset)).statusCode).toBe(204);
    expect((await post('/api/auth/verify-email', { token: verifyToken })).statusCode).toBe(204);
  });

  it('refuses a login whose old password was being verified during the reset', async () => {
    await register();
    const token = await requestLink();
    const actual = await vi.importActual<typeof import('./password.ts')>('./password.ts');
    let resetSession = '';
    vi.mocked(verifyPassword).mockImplementationOnce(async (hash, password) => {
      const matches = await actual.verifyPassword(hash, password);
      resetSession = sessionOf(await reset(token));
      return matches;
    });

    const response = await login(DANA.password);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'bad_credentials' });
    expect(response.cookies.find((cookie) => cookie.name === 'session')!.value).toBe('');
    expect(await database.db.select().from(sessions)).toHaveLength(1);
    expect((await me(resetSession)).statusCode).toBe(200);
  });

  it('sets a password on an Account that has none', async () => {
    await register();
    await database.db.update(accounts).set({ passwordHash: null });
    const token = await requestLink();
    expect((await reset(token)).statusCode).toBe(200);
    expect((await login(NEW_PASSWORD)).statusCode).toBe(200);
  });

  it('voids the other reset links and the verify links', async () => {
    await register();
    const verifyToken = /verify-email\?token=([\w-]+)/.exec((await mails()).join(''))![1]!;
    const first = await requestLink();
    const second = await requestLink();
    expect((await check(first)).statusCode).toBe(204);
    expect((await reset(second)).statusCode).toBe(200);

    for (const token of [first, second]) {
      const expected = { error: 'link_invalid', email: DANA.email };
      expect((await check(token)).json()).toEqual(expected);
      expect((await reset(token, 'another-password-9')).json()).toEqual(expected);
    }
    expect((await post('/api/auth/verify-email', { token: verifyToken })).statusCode).toBe(400);
    expect((await login(NEW_PASSWORD)).statusCode).toBe(200);
  });

  it('lets one of two saves with the same token succeed', async () => {
    await register();
    const token = await requestLink();
    const responses = await Promise.all([reset(token), reset(token, 'another-password-9')]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 400]);
  });

  it('accepts a link just before 60 minutes and refuses it after', async () => {
    await register();
    const token = await requestLink();
    later(60 * MINUTE + 1000);
    expect((await check(token)).json()).toEqual({ error: 'link_invalid', email: DANA.email });
    expect((await reset(token)).json()).toEqual({ error: 'link_invalid', email: DANA.email });
    expect((await login(DANA.password)).statusCode).toBe(200);
    vi.useRealTimers();
    later(59 * MINUTE);
    expect((await reset(token)).statusCode).toBe(200);
  });

  it.each([undefined, 'unknown', 'x'.repeat(500)])('refuses the token %#', async (token) => {
    await register();
    expect((await check(token)).json()).toEqual({ error: 'link_invalid' });
    expect((await reset(token)).json()).toEqual({ error: 'link_invalid' });
  });

  it('refuses a verify token without naming its email', async () => {
    await register();
    const token = /verify-email\?token=([\w-]+)/.exec((await mails()).join(''))![1]!;
    expect((await check(token)).json()).toEqual({ error: 'link_invalid' });
    expect((await reset(token)).json()).toEqual({ error: 'link_invalid' });
  });

  it.each([
    ['short', 'password_short'],
    ['password123', 'password_common'],
    ['x'.repeat(129), 'password_long'],
    ['', 'password_required'],
  ])('refuses the password "%s" and keeps the link', async (password, code) => {
    await register();
    const token = await requestLink();
    const response = await reset(token, password);
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_input', fields: { password: code } });
    expect((await reset(token)).statusCode).toBe(200);
  });
});
