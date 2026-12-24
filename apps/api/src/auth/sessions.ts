import { createHash, randomBytes } from 'node:crypto';
import type { Player } from '@holiday-invaders/shared';
import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Database } from '../db/client.ts';
import { accounts, sessions } from '../db/schema.ts';

export const SESSION_COOKIE = 'session';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// No Expires or Max-Age: the cookie ends when the browser closes.
const cookieOptions = (request: FastifyRequest) => ({
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: request.protocol === 'https',
});

/** Deletes the session named by the request's cookie, if there is one. */
export async function deleteSession(database: Database, request: FastifyRequest) {
  const token = request.cookies[SESSION_COOKIE];
  if (token) await database.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

/** Logs the Account in, replacing whatever session the browser had. Returns the new session's key. */
export async function startSession(
  database: Database,
  request: FastifyRequest,
  reply: FastifyReply,
  accountId: string,
) {
  await deleteSession(database, request);
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  await database.db.insert(sessions).values({ tokenHash, accountId });
  reply.setCookie(SESSION_COOKIE, token, cookieOptions(request));
  return tokenHash;
}

/** Takes back a session that this request has just started. */
export async function revokeSession(
  database: Database,
  request: FastifyRequest,
  reply: FastifyReply,
  tokenHash: string,
) {
  await database.db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  reply.clearCookie(SESSION_COOKIE, cookieOptions(request));
}

export async function endSession(
  database: Database,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  await deleteSession(database, request);
  reply.clearCookie(SESSION_COOKIE, cookieOptions(request));
}

export async function findSessionPlayer(
  database: Database,
  request: FastifyRequest,
): Promise<Player | undefined> {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) return undefined;
  const [player] = await database.db
    .select({ id: accounts.id, displayName: accounts.displayName, verified: accounts.verified })
    .from(sessions)
    .innerJoin(accounts, eq(accounts.id, sessions.accountId))
    .where(eq(sessions.tokenHash, hashToken(token)));
  return player;
}
