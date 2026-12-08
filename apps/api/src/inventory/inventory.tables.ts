import {
  defectReasonSchema,
  movementTypeSchema,
  stockBucketSchema,
  vendorActionSchema,
} from '@repairflow/contracts';
import { sql } from 'drizzle-orm';
import {
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

// Zod types `options` as an array, and Drizzle asks for one that is never empty.
const values = <T extends string>({ options }: { options: T[] }) =>
  options as [T, ...T[]];

const stockBucket = pgEnum('stock_bucket', values(stockBucketSchema));
const movementType = pgEnum('movement_type', values(movementTypeSchema));
const defectReason = pgEnum('defect_reason', values(defectReasonSchema));
const vendorAction = pgEnum('vendor_action', values(vendorActionSchema));

export const parts = pgTable('parts', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  name: text('name').notNull(),
  unitCostSatang: integer('unit_cost_satang').notNull(),
  unitPriceSatang: integer('unit_price_satang').notNull(),
});

export const stockLevels = pgTable('stock_levels', {
  shopId: uuid('shop_id').notNull(),
  partId: uuid('part_id').notNull(),
  available: integer('available').default(0).notNull(),
  reserved: integer('reserved').default(0).notNull(),
  quarantine: integer('quarantine').default(0).notNull(),
  defective: integer('defective').default(0).notNull(),
  atVendor: integer('at_vendor').default(0).notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  partId: uuid('part_id').notNull(),
  type: movementType('movement_type').notNull(),
  from: stockBucket('from_bucket').notNull(),
  to: stockBucket('to_bucket').notNull(),
  quantity: integer('quantity').notNull(),
  unitCostSatang: integer('unit_cost_satang'),
  workOrderId: uuid('work_order_id'),
  reservationId: uuid('reservation_id'),
  defectReason: defectReason('defect_reason'),
  vendorAction: vendorAction('vendor_action'),
  reason: text('reason'),
  actorUserId: uuid('actor_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .default(sql`clock_timestamp()`)
    .notNull(),
});
