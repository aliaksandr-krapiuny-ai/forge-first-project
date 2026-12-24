import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** Facts about the installation itself. */
export const appMeta = pgTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Trimmed and lower-cased before it is stored. */
    email: text('email').notNull().unique('accounts_email_unique'),
    /** Empty for Accounts that only sign in through a provider. */
    passwordHash: text('password_hash'),
    verified: boolean('verified').notNull().default(false),
    /** Empty until onboarding gives the Account a name. */
    displayName: text('display_name'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** Last resend of the verification email; empty until the first one. */
    verificationResentAt: timestamp('verification_resent_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('accounts_display_name_unique').on(sql`lower(${table.displayName})`)],
);

/** Which version of the Terms of Use and Privacy Notice an Account accepted, and when. */
export const acceptances = pgTable(
  'acceptances',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.version] })],
);

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the cookie's token; the token itself is never stored. */
    tokenHash: text('token_hash').primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('sessions_account_id_index').on(table.accountId)],
);

/** Single-use links sent by email. */
export const emailTokens = pgTable(
  'email_tokens',
  {
    /** SHA-256 of the link's token; the token itself is never stored. */
    tokenHash: text('token_hash').primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** What the link does: 'verify' or 'reset'. */
    purpose: text('purpose').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** When a reset link was used up or voided; verify links are deleted instead. */
    usedAt: timestamp('used_at', { withTimezone: true }),
  },
  (table) => [index('email_tokens_account_id_index').on(table.accountId)],
);
