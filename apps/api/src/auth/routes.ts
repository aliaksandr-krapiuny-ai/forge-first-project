import {
  type AvailabilityResponse,
  availabilityRequestSchema,
  type ErrorResponse,
  type FieldErrors,
  fieldErrorsOf,
  forgotPasswordRequestSchema,
  LEGAL_VERSION,
  loginRequestSchema,
  type PlayerResponse,
  registerRequestSchema,
  type RegisterResponse,
  type ResendResponse,
  resetLinkRequestSchema,
  resetPasswordRequestSchema,
  verifyEmailRequestSchema,
} from '@holiday-invaders/shared';
import { setImmediate } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Database } from '../db/client.ts';
import { acceptances, accounts } from '../db/schema.ts';
import { currentPlayer } from './current-player.ts';
import { hashPassword, isCommonPassword, verifyPassword } from './password.ts';
import { findResetLink, resetPassword, sendPasswordResetEmail } from './password-reset.ts';
import { endSession, revokeSession, startSession } from './sessions.ts';
import {
  type MailSettings,
  resendVerificationEmail,
  sendVerificationEmail,
  verifyEmail,
} from './verification.ts';

const PUBLIC = { config: { public: true } };

const invalid = (reply: FastifyReply, fields: FieldErrors) =>
  reply.code(400).send({ error: 'invalid_input', fields } satisfies ErrorResponse);

const conflict = (reply: FastifyReply, fields: FieldErrors) =>
  reply.code(409).send({ error: 'conflict', fields } satisfies ErrorResponse);

const badResetLink = (reply: FastifyReply, email?: string) =>
  reply.code(400).send({ error: 'link_invalid', email } satisfies ErrorResponse);

export function registerAuthRoutes(app: FastifyInstance, database: Database, mail: MailSettings) {
  const { db } = database;

  const isNameTaken = async (name: string) => {
    const found = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(sql`lower(${accounts.displayName}) = lower(${name})`);
    return found.length > 0;
  };

  const takenFields = async (email: string, displayName: string): Promise<FieldErrors> => {
    const found = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.email, email));
    return {
      ...(found.length > 0 && { email: 'email_taken' }),
      ...((await isNameTaken(displayName)) && { displayName: 'name_taken' }),
    };
  };

  app.post('/api/auth/register', PUBLIC, async (request, reply) => {
    const input = registerRequestSchema.safeParse(request.body ?? {});
    const fields: FieldErrors = input.success ? {} : fieldErrorsOf(input.error);
    const password = (request.body as { password?: unknown } | null)?.password;
    if (!fields.password && typeof password === 'string' && isCommonPassword(password.normalize('NFC'))) {
      fields.password = 'password_common';
    }
    if (!input.success || fields.password) return invalid(reply, fields);

    const { email, displayName } = input.data;
    const taken = await takenFields(email, displayName);
    if (Object.keys(taken).length > 0) return conflict(reply, taken);

    const passwordHash = await hashPassword(input.data.password);
    // One transaction: no Account exists without its record of the accepted version.
    const account = await db.transaction(async (tx) => {
      // Another request may have taken the email or the name since the check above;
      // the unique indexes then make this insert do nothing.
      const [created] = await tx
        .insert(accounts)
        .values({ email, displayName, passwordHash })
        .onConflictDoNothing()
        .returning({
          id: accounts.id,
          displayName: accounts.displayName,
          verified: accounts.verified,
        });
      if (created) {
        await tx.insert(acceptances).values({ accountId: created.id, version: LEGAL_VERSION });
      }
      return created;
    });
    if (!account) return conflict(reply, await takenFields(email, displayName));

    await startSession(database, request, reply, account.id);

    // The Account exists by now: a failed email is not a failed registration.
    let verificationEmailSent = true;
    try {
      await sendVerificationEmail(database, mail, { id: account.id, email });
    } catch (error) {
      request.log.error(error);
      verificationEmailSent = false;
    }
    return reply
      .code(201)
      .send({ player: account, verificationEmailSent } satisfies RegisterResponse);
  });

  app.post('/api/auth/verify-email', PUBLIC, async (request, reply) => {
    const input = verifyEmailRequestSchema.safeParse(request.body ?? {});
    if (!input.success || !(await verifyEmail(database, input.data.token))) {
      return reply.code(400).send({ error: 'link_invalid' } satisfies ErrorResponse);
    }
    return reply.code(204).send();
  });

  // Work that goes on after its request was answered; closing the app waits for it.
  const pending = new Set<Promise<void>>();
  app.addHook('onClose', async () => {
    await Promise.all(pending);
  });

  app.post('/api/auth/forgot-password', PUBLIC, async (request, reply) => {
    const input = forgotPasswordRequestSchema.safeParse(request.body ?? {});
    if (!input.success) return invalid(reply, fieldErrorsOf(input.error));

    // Not awaited: neither the answer nor its time may tell whether the Account exists.
    const work: Promise<void> = setImmediate()
      .then(() => sendPasswordResetEmail(database, mail, input.data.email))
      .catch((error: unknown) => request.log.error(error))
      .finally(() => pending.delete(work));
    pending.add(work);
    return reply.code(204).send();
  });

  app.post('/api/auth/check-reset-link', PUBLIC, async (request, reply) => {
    const input = resetLinkRequestSchema.safeParse(request.body ?? {});
    if (!input.success) return badResetLink(reply);
    const link = await findResetLink(database, input.data.token);
    if (!link.usable) return badResetLink(reply, link.email);
    return reply.code(204).send();
  });

  app.post('/api/auth/reset-password', PUBLIC, async (request, reply) => {
    const link = resetLinkRequestSchema.safeParse(request.body ?? {});
    if (!link.success) return badResetLink(reply);
    const input = resetPasswordRequestSchema.safeParse(request.body);
    if (!input.success) return invalid(reply, fieldErrorsOf(input.error));
    const { token, password } = input.data;
    if (isCommonPassword(password)) return invalid(reply, { password: 'password_common' });

    // Checked first, so that a bad link costs no password hashing.
    const found = await findResetLink(database, token);
    const player = found.usable ? await resetPassword(database, token, password) : undefined;
    if (!player) return badResetLink(reply, found.email);

    await startSession(database, request, reply, player.id);
    return reply.send({ player } satisfies PlayerResponse);
  });

  app.post('/api/auth/resend-verification', async (request, reply) => {
    const outcome = await resendVerificationEmail(database, mail, currentPlayer(request).id);
    if ('cooldown' in outcome) {
      return reply.code(429).send({
        error: 'resend_cooldown',
        retryAfterSeconds: outcome.cooldown,
      } satisfies ErrorResponse);
    }
    return reply.send(outcome satisfies ResendResponse);
  });

  app.post('/api/auth/login', PUBLIC, async (request, reply) => {
    const input = loginRequestSchema.safeParse(request.body ?? {});
    if (!input.success) return invalid(reply, fieldErrorsOf(input.error));

    const [account] = await db.select().from(accounts).where(eq(accounts.email, input.data.email));
    if (!(await verifyPassword(account?.passwordHash, input.data.password))) {
      return reply.code(401).send({ error: 'bad_credentials' } satisfies ErrorResponse);
    }

    const session = await startSession(database, request, reply, account!.id);
    // A password reset may have committed while the old password was being verified, and
    // ended the Account's sessions before this one existed.
    const [current] = await db
      .select({ passwordHash: accounts.passwordHash })
      .from(accounts)
      .where(eq(accounts.id, account!.id));
    if (current?.passwordHash !== account!.passwordHash) {
      await revokeSession(database, request, reply, session);
      return reply.code(401).send({ error: 'bad_credentials' } satisfies ErrorResponse);
    }
    const { id, displayName, verified } = account!;
    return reply.send({ player: { id, displayName, verified } } satisfies PlayerResponse);
  });

  app.post('/api/auth/logout', async (request, reply) => {
    await endSession(database, request, reply);
    return reply.code(204).send();
  });

  app.get('/api/auth/me', async (request): Promise<PlayerResponse> => {
    return { player: currentPlayer(request) };
  });

  app.get(
    '/api/auth/display-name-availability',
    PUBLIC,
    async (request, reply) => {
      const input = availabilityRequestSchema.safeParse(request.query);
      if (!input.success) return invalid(reply, fieldErrorsOf(input.error));
      const available = !(await isNameTaken(input.data.name));
      return reply.send({ available } satisfies AvailabilityResponse);
    },
  );
}
