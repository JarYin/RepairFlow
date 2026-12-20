import {
  contactTaskEventSchema,
  decisionChannelSchema,
} from '@repairflow/contracts';
import { pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Zod types `options` as an array, and Drizzle asks for one that is never empty.
const values = <T extends string>({ options }: { options: T[] }) =>
  options as [T, ...T[]];

const decisionChannel = pgEnum(
  'decision_channel',
  values(decisionChannelSchema),
);
const contactTaskStatus = pgEnum('contact_task_status', ['OPEN', 'DONE']);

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

export const customerContactTasks = pgTable('customer_contact_tasks', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  customerId: uuid('customer_id').notNull(),
  workOrderId: uuid('work_order_id'),
  eventType: text('event_type', {
    enum: values(contactTaskEventSchema),
  }).notNull(),
  status: contactTaskStatus('status').default('OPEN').notNull(),
  contactChannel: decisionChannel('contact_channel'),
  contactedByUserId: uuid('contacted_by_user_id'),
  contactedAt: timestamp('contacted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});
