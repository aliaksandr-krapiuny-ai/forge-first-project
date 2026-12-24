import { randomBytes } from 'node:crypto';
import type { Player } from '@holiday-invaders/shared';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { accounts, emailTokens, sessions } from '../db/schema.ts';
import { hashPassword } from './password.ts';
import { hashToken } from './sessions.ts';
import type { MailSettings } from './verification.ts';

const LINK_MINUTES = 60;
const PURPOSE = 'reset';

/**
 * Sends a reset link when the email has an Account, else does nothing. Earlier links keep
 * working. The token goes in the fragment of the link, which no browser sends to a server.
 */
export async function sendPasswordResetEmail(
  { db }: Database,
  { mailer, appUrl }: MailSettings,
  email: string,
) {
  const [account] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.email, email));
  if (!account) return;

  const token = randomBytes(32).toString('base64url');
  await db.insert(emailTokens).values({
    tokenHash: hashToken(token),
    accountId: account.id,
    purpose: PURPOSE,
    expiresAt: new Date(Date.now() + LINK_MINUTES * 60 * 1000),
  });
  const link = `${appUrl}/reset-password#token=${token}`;
  await mailer.send({
    to: email,
    subject: 'Reset your password',
    text: [
      'Open this link to set a new password:',
      '',
      link,
      '',
      `The link works once and for ${LINK_MINUTES} minutes.`,
    ].join('\n'),
    link,
    privateLink: true,
  });
}

export interface ResetLink {
  usable: boolean;
  /** Of the Account the link was sent to, also when the link is used up or expired. */
  email?: string;
}

/** What a reset link is good for. Changes nothing. */
export async function findResetLink({ db }: Database, token: string): Promise<ResetLink> {
  const [found] = await db
    .select({
      email: accounts.email,
      usedAt: emailTokens.usedAt,
      expiresAt: emailTokens.expiresAt,
    })
    .from(emailTokens)
    .innerJoin(accounts, eq(accounts.id, emailTokens.accountId))
    .where(and(eq(emailTokens.tokenHash, hashToken(token)), eq(emailTokens.purpose, PURPOSE)));
  if (!found) return { usable: false };
  return { usable: found.usedAt === null && found.expiresAt > new Date(), email: found.email };
}

/**
 * Uses up the link: sets the password, marks the Account Verified, ends all of its sessions
 * and voids its other email links. Undefined when the link cannot be used.
 */
export async function resetPassword(
  { db }: Database,
  token: string,
  password: string,
): Promise<Player | undefined> {
  // Hashed before the transaction, which would otherwise hold the database meanwhile.
  const passwordHash = await hashPassword(password);
  return db.transaction(async (tx) => {
    const now = new Date();
    // Marking is the check: of two requests with one token, only one gets the row.
    const [used] = await tx
      .update(emailTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(emailTokens.tokenHash, hashToken(token)),
          eq(emailTokens.purpose, PURPOSE),
          isNull(emailTokens.usedAt),
          gt(emailTokens.expiresAt, now),
        ),
      )
      .returning({ accountId: emailTokens.accountId });
    if (!used) return undefined;
    const { accountId } = used;

    const [player] = await tx
      .update(accounts)
      .set({ passwordHash, verified: true })
      .where(eq(accounts.id, accountId))
      .returning({
        id: accounts.id,
        displayName: accounts.displayName,
        verified: accounts.verified,
      });
    await tx.delete(sessions).where(eq(sessions.accountId, accountId));
    // Reset links are kept, marked as used, so that they still name their email.
    await tx
      .update(emailTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(emailTokens.accountId, accountId),
          eq(emailTokens.purpose, PURPOSE),
          isNull(emailTokens.usedAt),
        ),
      );
    await tx
      .delete(emailTokens)
      .where(and(eq(emailTokens.accountId, accountId), eq(emailTokens.purpose, 'verify')));
    return player;
  });
}
