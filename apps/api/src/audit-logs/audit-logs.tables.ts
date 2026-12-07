import { jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';

export const auditLogs = pgTable('audit_logs', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  actorUserId: uuid('actor_user_id'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: uuid('entity_id'),
  details: jsonb('details').notNull(),
});
