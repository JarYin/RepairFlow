import {
  date,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const workOrderStatus = pgEnum('work_order_status', [
  'RECEIVED',
  'DIAGNOSING',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_PARTS',
  'IN_PROGRESS',
  'COMPLETED',
  'DELIVERED',
  'CANCELLED',
]);

export const workOrderCounters = pgTable('work_order_counters', {
  shopId: uuid('shop_id').primaryKey(),
  lastNumber: integer('last_number').notNull(),
});

export const workOrders = pgTable('work_orders', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  number: integer('number').notNull(),
  deviceId: uuid('device_id').notNull(),
  status: workOrderStatus('status').default('RECEIVED').notNull(),
  problemDescription: text('problem_description').notNull(),
  repairNotes: text('repair_notes'),
  promisedDate: date('promised_date'),
  technicianUserId: uuid('technician_user_id'),
  createdByUserId: uuid('created_by_user_id').notNull(),
  cancellationReason: text('cancellation_reason'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const statusHistory = pgTable('status_history', {
  shopId: uuid('shop_id').notNull(),
  workOrderId: uuid('work_order_id').notNull(),
  fromStatus: workOrderStatus('from_status'),
  toStatus: workOrderStatus('to_status').notNull(),
  changedByUserId: uuid('changed_by_user_id').notNull(),
  reason: text('reason'),
  changedAt: timestamp('changed_at', { withTimezone: true }),
});

export const workOrderImages = pgTable('work_order_images', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  workOrderId: uuid('work_order_id').notNull(),
  blobPathname: text('blob_pathname').notNull(),
  contentType: text('content_type').notNull(),
  uploadedByUserId: uuid('uploaded_by_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});
