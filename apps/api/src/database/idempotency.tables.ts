import { integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';

export const idempotencyKeys = pgTable('idempotency_keys', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  operation: text('operation').notNull(),
  key: text('key').notNull(),
  requestHash: text('request_hash').notNull(),
  responseStatus: integer('response_status'),
  responseBody: jsonb('response_body'),
});
