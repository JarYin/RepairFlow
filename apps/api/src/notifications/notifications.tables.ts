import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const notifications = pgTable('notifications', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  recipientUserId: uuid('recipient_user_id').notNull(),
  workOrderId: uuid('work_order_id'),
  eventType: text('event_type').notNull(),
  body: text('body').notNull(),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});
