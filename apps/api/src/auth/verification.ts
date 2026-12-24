import { randomBytes } from 'node:crypto';
import { RESEND_COOLDOWN_SECONDS, type ResendResponse } from '@holiday-invaders/shared';
import { and, eq, gt, isNull, lte, or } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { accounts, emailTokens } from '../db/schema.ts';
import type { Mailer } from '../mail/index.ts';
import { hashToken } from './sessions.ts';

const LINK_HOURS = 24;
const PURPOSE = 'verify';

export interface MailSettings {
  mailer: Mailer;
  /** Base address of links; never taken from a request. */
  appUrl: string;
}

/** Makes a new link and sends it. Earlier links of the Account keep working. */
export async function sendVerificationEmail(
  { db }: Database,
  { mailer, appUrl }: MailSettings,
  account: { id: string; email: string },
) {
  const token = randomBytes(32).toString('base64url');
  await db.insert(emailTokens).values({
    tokenHash: hashToken(token),
    accountId: account.id,
    purpose: PURPOSE,
    expiresAt: new Date(Date.now() + LINK_HOURS * 60 * 60 * 1000),
  });
  const link = `${appUrl}/verify-email?token=${token}`;
  await mailer.send({
    to: account.email,
    subject: 'Verify your email address',
    text: [
      'Open this link to verify your email address:',
      '',
      link,
      '',
      `The link works once and for ${LINK_HOURS} hours.`,
    ].join('\n'),
    link,
  });
}

/** Uses up the link's token. False when it is unknown, used or expired. */
export async function verifyEmail({ db }: Database, token: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Deleting is the check: of two requests with one token, only one gets the row.
    const [used] = await tx
      .delete(emailTokens)
      .where(
        and(
          eq(emailTokens.tokenHash, hashToken(token)),
          eq(emailTokens.purpose, PURPOSE),
          gt(emailTokens.expiresAt, new Date()),
        ),
      )
      .returning({ accountId: emailTokens.accountId });
    if (!used) return false;

    await tx.update(accounts).set({ verified: true }).where(eq(accounts.id, used.accountId));
    await tx
      .delete(emailTokens)
      .where(and(eq(emailTokens.accountId, used.accountId), eq(emailTokens.purpose, PURPOSE)));
    return true;
  });
}

export type ResendOutcome = ResendResponse | { cooldown: number };

/** Sends a new link, at most once per cooldown. Throws when the email cannot be written. */
export async function resendVerificationEmail(
  database: Database,
  settings: MailSettings,
  accountId: string,
): Promise<ResendOutcome> {
  const { db } = database;
  const now = new Date();
  const cooldownStart = new Date(now.getTime() - RESEND_COOLDOWN_SECONDS * 1000);

  // Claimed before sending, so that requests made together send one email.
  const [claimed] = await db
    .update(accounts)
    .set({ verificationResentAt: now })
    .where(
      and(
        eq(accounts.id, accountId),
        eq(accounts.verified, false),
        or(
          isNull(accounts.verificationResentAt),
          lte(accounts.verificationResentAt, cooldownStart),
        ),
      ),
    )
    .returning({ id: accounts.id, email: accounts.email });

  if (!claimed) {
    const [account] = await db
      .select({ verified: accounts.verified, resentAt: accounts.verificationResentAt })
      .from(accounts)
      .where(eq(accounts.id, accountId));
    if (account?.verified) return { verified: true, retryAfterSeconds: 0 };
    const elapsed = now.getTime() - (account?.resentAt ?? now).getTime();
    const left = Math.ceil(RESEND_COOLDOWN_SECONDS - elapsed / 1000);
    return { cooldown: Math.min(Math.max(left, 1), RESEND_COOLDOWN_SECONDS) };
  }

  try {
    await sendVerificationEmail(database, settings, claimed);
  } catch (error) {
    await db
      .update(accounts)
      .set({ verificationResentAt: null })
      .where(and(eq(accounts.id, accountId), eq(accounts.verificationResentAt, now)));
    throw error;
  }
  return { verified: false, retryAfterSeconds: RESEND_COOLDOWN_SECONDS };
}
