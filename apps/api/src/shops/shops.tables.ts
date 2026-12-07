import {
  date,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const shops = pgTable('shops', {
  id: uuid('id').notNull(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  timezone: text('timezone').default('Asia/Bangkok').notNull(),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
});

export const signupCounters = pgTable('signup_counters', {
  scope: text('scope', { enum: ['IP', 'DAY'] }).notNull(),
  scopeKeyHash: text('scope_key_hash').notNull(),
  windowDate: date('window_date').notNull(),
  count: integer('count').notNull(),
});
