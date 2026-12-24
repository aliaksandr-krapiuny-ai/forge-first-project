import { createHash } from 'node:crypto';
import { LEGAL_VERSION, playerResponseSchema } from '@holiday-invaders/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { type Database, migrateDatabase, openDatabase } from '../db/client.ts';
import { acceptances, accounts, emailTokens, sessions } from '../db/schema.ts';
import type { Message } from '../mail/index.ts';
import { currentPlayer } from './index.ts';

const HOST = 'localhost:3000';
const PASSWORD = 'tinsel-reindeer-42';
const CONSENT = { confirmAge: true, acceptTerms: true };
const DANA = { email: 'dana@example.com', password: PASSWORD, displayName: 'Dana', ...CONSENT };

let database: Database;
/** The emails of the current test. */
let sent: Message[];
let app: Awaited<ReturnType<typeof buildApp>>;

beforeEach(async () => {
  sent = [];
  database = await openDatabase();
  await migrateDatabase(database);
  app = await buildApp({
    database,
    mailer: { send: async (message) => void sent.push(message) },
    appUrl: 'http://localhost:3000',
  });
});

afterEach(async () => {
  await app.close();
  await database.close();
});

interface Sent {
  body?: object;
  token?: string;
  origin?: string;
}

function send(method: 'GET' | 'POST', url: string, { body, token, origin }: Sent = {}) {
  return app.inject({
    method,
    url,
    payload: body,
    headers: { host: HOST, ...(origin !== undefined && { origin }) },
    cookies: token ? { session: token } : {},
  });
}

const register = (body: object = DANA, token?: string) =>
  send('POST', '/api/auth/register', { body, token });

const login = (body: object = DANA, token?: string) =>
  send('POST', '/api/auth/login', { body, token });

const tokenOf = (response: Awaited<ReturnType<typeof send>>) =>
  response.cookies.find((cookie) => cookie.name === 'session')!.value;

const accountCount = async () => (await database.db.select().from(accounts)).length;
const sessionCount = async () => (await database.db.select().from(sessions)).length;
const acceptanceRows = () => database.db.select().from(acceptances);

describe('register', () => {
  it('creates the Account and a session', async () => {
    const response = await register({ ...DANA, email: '  Dana@Example.COM ', displayName: ' Dana ' });
    expect(response.statusCode).toBe(201);
    const { player } = playerResponseSchema.parse(response.json());
    expect(response.json()).toEqual({
      player: { id: player.id, displayName: 'Dana', verified: false },
      verificationEmailSent: true,
    });
    expect(response.headers['cache-control']).toBe('no-store');

    const [account] = await database.db.select().from(accounts);
    expect(account).toMatchObject({ email: 'dana@example.com', verified: false });
    expect(account!.passwordHash).toMatch(/^\$argon2id\$/);

    const me = await send('GET', '/api/auth/me', { token: tokenOf(response) });
    expect(me.json()).toEqual({ player: { id: player.id, displayName: 'Dana', verified: false } });
  });

  it('records the accepted version and time, taking the version from the server', async () => {
    const before = Date.now();
    const response = await register({ ...DANA, version: '1999-01-01' });
    expect(response.statusCode).toBe(201);
    const [account] = await database.db.select().from(accounts);
    const rows = await acceptanceRows();
    expect(rows).toEqual([
      { accountId: account!.id, version: LEGAL_VERSION, acceptedAt: account!.createdAt },
    ]);
    expect(rows[0]!.acceptedAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(rows[0]!.acceptedAt.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('creates no Account when the acceptance cannot be recorded', async () => {
    await database.client.exec('drop table acceptances');
    expect((await register()).statusCode).toBe(500);
    expect(await accountCount()).toBe(0);
    expect(await sessionCount()).toBe(0);
  });

  it('deletes the acceptance with its Account', async () => {
    await register();
    await database.db.delete(accounts);
    expect(await acceptanceRows()).toEqual([]);
  });

  const AGE = { confirmAge: 'age_required' };
  const TERMS = { acceptTerms: 'terms_required' };

  it.each([
    [{ confirmAge: false }, AGE],
    [{ confirmAge: undefined }, AGE],
    [{ acceptTerms: false }, TERMS],
    [{ acceptTerms: undefined }, TERMS],
    [{ confirmAge: false, acceptTerms: false }, { ...AGE, ...TERMS }],
    [{ confirmAge: undefined, acceptTerms: undefined }, { ...AGE, ...TERMS }],
    [{ confirmAge: 'true', acceptTerms: 1 }, { ...AGE, ...TERMS }],
    [{ confirmAge: 1 }, AGE],
    [{ acceptTerms: 'true' }, TERMS],
  ])('creates nothing for the confirmations %j', async (change, fields) => {
    const response = await register({ ...DANA, ...change });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_input', fields });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(await accountCount()).toBe(0);
    expect(await sessionCount()).toBe(0);
    expect(await acceptanceRows()).toEqual([]);
    // No verification email: its token is stored before it is written.
    expect(await database.db.select().from(emailTokens)).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('sets a browser-session cookie and stores only the hash of its token', async () => {
    const response = await register();
    const header = String(response.headers['set-cookie']);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Lax');
    expect(header).toContain('Path=/');
    expect(header).not.toMatch(/Expires|Max-Age|Secure/i);

    const [session] = await database.db.select().from(sessions);
    expect(session!.tokenHash).toBe(
      createHash('sha256').update(tokenOf(response)).digest('hex'),
    );
  });

  it('marks the cookie Secure over HTTPS', async () => {
    // An injected request has no TLS socket; Fastify reads the protocol from this flag.
    app.addHook('onRequest', async (request) => {
      Object.assign(request.socket, { encrypted: true });
    });
    const response = await register();
    expect(String(response.headers['set-cookie'])).toContain('Secure');
  });

  it('rejects an email that exists, in any letter case', async () => {
    await register();
    const response = await register({ ...DANA, email: 'DANA@example.com', displayName: 'Other' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'conflict', fields: { email: 'email_taken' } });
    expect(await accountCount()).toBe(1);
    expect(await acceptanceRows()).toHaveLength(1);
  });

  it.each([
    ['Dana', 'dANA'],
    ['Éva', 'éVA'],
    ['Éva', 'E\u0301va'],
    ['Da na', 'Da   na'],
  ])('rejects the name %s taken as %s', async (first, second) => {
    await register({ ...DANA, displayName: first });
    const response = await register({ ...DANA, email: 'other@example.com', displayName: second });
    expect(response.json()).toEqual({ error: 'conflict', fields: { displayName: 'name_taken' } });
    expect(await accountCount()).toBe(1);
    expect(await acceptanceRows()).toHaveLength(1);
  });

  it.each([
    [{ displayName: 'ab' }, { displayName: 'name_length' }],
    [{ displayName: 'a'.repeat(21) }, { displayName: 'name_length' }],
    [{ displayName: '  ab  ' }, { displayName: 'name_length' }],
    [{ displayName: 'Da\u200bna' }, { displayName: 'name_invalid' }],
    [{ displayName: 'Da\tna' }, { displayName: 'name_invalid' }],
    [{ displayName: '\u3164\u3164\u3164' }, { displayName: 'name_invalid' }],
    [{ displayName: 'Da\u00a0na' }, { displayName: 'name_invalid' }],
    [{ displayName: 'Da\u2800na' }, { displayName: 'name_invalid' }],
    [{ displayName: '\u0301\u0301\u0301' }, { displayName: 'name_invalid' }],
    [{ email: `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}.com` }, { email: 'email_invalid' }],
    [{ password: 'short7!' }, { password: 'password_short' }],
    [{ password: 'x'.repeat(129) }, { password: 'password_long' }],
    [{ password: 'password' }, { password: 'password_common' }],
    [{ password: 'PassWord1' }, { password: 'password_common' }],
    [{ email: 'dana' }, { email: 'email_invalid' }],
    [{ email: '' }, { email: 'email_required' }],
  ])('rejects %j', async (change, fields) => {
    const response = await register({ ...DANA, ...change });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_input', fields });
    expect(await accountCount()).toBe(0);
  });

  it.each([
    { displayName: 'abc' },
    { displayName: '🎅'.repeat(20) },
    { password: 'qz7#kW9!' },
    { password: 'qz7#'.repeat(32) },
  ])('accepts %j at the limit', async (change) => {
    expect((await register({ ...DANA, ...change })).statusCode).toBe(201);
  });

  it.each([
    ['email', { ...DANA, displayName: 'Other' }, 'email_taken'],
    ['displayName', { ...DANA, email: 'other@example.com' }, 'name_taken'],
  ])('lets one of two requests with the same %s succeed', async (field, second, code) => {
    const responses = await Promise.all([register(DANA), register(second)]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    const rejected = responses.find((response) => response.statusCode === 409)!;
    expect(rejected.json().fields).toEqual({ [field]: code });
    expect(await accountCount()).toBe(1);
    expect(await acceptanceRows()).toHaveLength(1);
  });
});

describe('login', () => {
  beforeEach(async () => {
    await register();
    await database.db.delete(sessions);
  });

  it('starts a session for the correct email and password', async () => {
    const response = await login({ email: ' DANA@example.com', password: PASSWORD });
    expect(response.statusCode).toBe(200);
    expect(response.json().player.displayName).toBe('Dana');
    expect((await send('GET', '/api/auth/me', { token: tokenOf(response) })).statusCode).toBe(200);
  });

  it('answers the same for an unknown email and a wrong password', async () => {
    const wrong = await login({ ...DANA, password: 'not-the-password' });
    const unknown = await login({ ...DANA, email: 'nobody@example.com' });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(unknown.body).toBe(wrong.body);
    expect(wrong.json()).toEqual({ error: 'bad_credentials' });
    expect(wrong.headers['set-cookie']).toBeUndefined();
  });

  it('cannot log in to an Account without a password', async () => {
    await database.db.update(accounts).set({ passwordHash: null });
    expect((await login()).statusCode).toBe(401);
  });

  it('replaces the previous session of the browser', async () => {
    const first = tokenOf(await login());
    const second = tokenOf(await login(DANA, first));
    expect(second).not.toBe(first);
    expect(await sessionCount()).toBe(1);
    expect((await send('GET', '/api/auth/me', { token: first })).statusCode).toBe(401);

    await register({ ...DANA, email: 'other@example.com', displayName: 'Other' }, second);
    expect((await send('GET', '/api/auth/me', { token: second })).statusCode).toBe(401);
    expect(await sessionCount()).toBe(1);
  });
});

describe('input safety', () => {
  it('accepts the same password typed composed or decomposed', async () => {
    await register({ ...DANA, password: 'caf\u00e9-reindeer' });
    expect((await login({ ...DANA, password: 'cafe\u0301-reindeer' })).statusCode).toBe(200);
  });

  it.each([
    { email: 'da\u0000na@example.com' },
    { password: 'x'.repeat(1025) },
  ])('refuses the login value %#', async (change) => {
    expect((await login({ ...DANA, ...change })).statusCode).toBe(400);
  });

  it('tells nothing about an unexpected failure', async () => {
    app.get('/api/boom', { config: { public: true } }, async () => {
      throw new Error('secret database detail');
    });
    const response = await send('GET', '/api/boom');
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: 'internal' });
  });
});

describe('protection', () => {
  it.each([undefined, 'unknown-token'])('answers 401 with the cookie %s', async (token) => {
    const response = await send('GET', '/api/auth/me', { token });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthorized' });
    expect((await send('POST', '/api/auth/logout', { token })).statusCode).toBe(401);
  });

  it('protects a new route that has no public mark', async () => {
    app.get('/api/scores', async (request) => ({ name: currentPlayer(request).displayName }));
    expect((await send('GET', '/api/scores')).statusCode).toBe(401);
    expect((await send('GET', '/%61pi/scores')).statusCode).toBe(401);
    expect((await send('GET', '/api/scores?x=1')).statusCode).toBe(401);

    const token = tokenOf(await register());
    expect((await send('GET', '/api/scores', { token })).json()).toEqual({ name: 'Dana' });
  });

  it('keeps the public routes open', async () => {
    expect((await send('GET', '/api/health')).statusCode).toBe(200);
    expect((await send('GET', '/api/auth/display-name-availability?name=Dana')).statusCode).toBe(200);
  });

  it('logs out: the session is deleted and the cookie cleared', async () => {
    const token = tokenOf(await register());
    const response = await send('POST', '/api/auth/logout', { token });
    expect(response.statusCode).toBe(204);
    expect(response.cookies[0]).toMatchObject({ name: 'session', value: '', path: '/' });
    expect(response.cookies[0]!.expires!.getTime()).toBeLessThan(Date.now());
    expect(await sessionCount()).toBe(0);
    expect((await send('GET', '/api/auth/me', { token })).statusCode).toBe(401);
  });

  it.each(['https://evil.example', 'http://localhost:5555', 'https://localhost:3000', 'null'])(
    'rejects the origin %s and changes nothing',
    async (origin) => {
      const token = tokenOf(await register());
      const requests = [
        send('POST', '/api/auth/logout', { token, origin }),
        send('POST', '/api/auth/register', {
          body: { ...DANA, email: 'other@example.com', displayName: 'Other' },
          origin,
        }),
        send('POST', '/%61pi/auth/logout', { token, origin }),
        send('GET', '/api/health', { origin }),
      ];
      for (const response of await Promise.all(requests)) {
        expect(response.statusCode).toBe(403);
        expect(response.json()).toEqual({ error: 'forbidden_origin' });
      }
      expect(await accountCount()).toBe(1);
      expect(await sessionCount()).toBe(1);
    },
  );

  it('accepts its own origin', async () => {
    const response = await send('POST', '/api/auth/register', {
      body: DANA,
      origin: `http://${HOST}`,
    });
    expect(response.statusCode).toBe(201);
  });

  it('answers a broken body with a code', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_input' });
  });
});

describe('Display Name availability', () => {
  const availability = (name: string) =>
    send('GET', `/api/auth/display-name-availability?name=${encodeURIComponent(name)}`);

  it('tells whether a name is taken, ignoring case', async () => {
    await register();
    expect((await availability(' DANA ')).json()).toEqual({ available: false });
    expect((await availability('Dane')).json()).toEqual({ available: true });
  });

  it('rejects a name that breaks the rules', async () => {
    const response = await availability('ab');
    expect(response.statusCode).toBe(400);
    expect(response.json().fields).toEqual({ name: 'name_length' });
  });
});
