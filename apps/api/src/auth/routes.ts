import {
  type AvailabilityResponse,
  availabilityRequestSchema,
  type ErrorResponse,
  type FieldErrors,
  fieldErrorsOf,
  loginRequestSchema,
  type PlayerResponse,
  registerRequestSchema,
  type RegisterResponse,
  type ResendResponse,
  verifyEmailRequestSchema,
} from '@holiday-invaders/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Database } from '../db/client.ts';
import { accounts } from '../db/schema.ts';
import { currentPlayer } from './current-player.ts';
import { hashPassword, isCommonPassword, verifyPassword } from './password.ts';
import { endSession, startSession } from './sessions.ts';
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

    // Another request may have taken the email or the name since the check above;
    // the unique indexes then make this insert do nothing.
    const [account] = await db
      .insert(accounts)
      .values({ email, displayName, passwordHash: await hashPassword(input.data.password) })
      .onConflictDoNothing()
      .returning({
        id: accounts.id,
        displayName: accounts.displayName,
        verified: accounts.verified,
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

    await startSession(database, request, reply, account!.id);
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
