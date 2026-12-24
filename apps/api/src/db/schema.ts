import { pgTable, text } from 'drizzle-orm/pg-core';

/** Facts about the installation itself. Account tables arrive with FF-10. */
export const appMeta = pgTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
