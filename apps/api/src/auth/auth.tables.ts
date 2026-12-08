import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const sessions = pgTable('sessions', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  userId: uuid('user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

export const refreshTokens = pgTable('refresh_tokens', {
  shopId: uuid('shop_id').notNull(),
  sessionId: uuid('session_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const loginAttempts = pgTable('login_attempts', {
  shopId: uuid('shop_id').notNull(),
  loginId: text('login_id').notNull(),
  failedCount: integer('failed_count').default(0).notNull(),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
});
