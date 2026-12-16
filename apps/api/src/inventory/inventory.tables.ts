import {
  defectReasonSchema,
  movementTypeSchema,
  stockBucketSchema,
  vendorActionSchema,
} from '@repairflow/contracts';
import { sql } from 'drizzle-orm';
import {
  bigint,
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
const partRequestStatus = pgEnum('part_request_status', [
  'QUEUED',
  'FULFILLED',
  'CANCELLED',
]);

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

/** The part of a request that stock could not cover, waiting its turn. */
export const partRequests = pgTable('part_requests', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  workOrderId: uuid('work_order_id').notNull(),
  partId: uuid('part_id').notNull(),
  quotationItemId: uuid('quotation_item_id'),
  replacesMovementId: uuid('replaces_movement_id'),
  quantity: integer('quantity').notNull(),
  allocatedQuantity: integer('allocated_quantity').default(0).notNull(),
  /** Lowest first, counted for each Part on its own. */
  queuePosition: bigint('queue_position', { mode: 'number' }).notNull(),
  status: partRequestStatus('status').default('QUEUED').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const reservations = pgTable('reservations', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  workOrderId: uuid('work_order_id').notNull(),
  partId: uuid('part_id').notNull(),
  quotationItemId: uuid('quotation_item_id'),
  replacesMovementId: uuid('replaces_movement_id'),
  partRequestId: uuid('part_request_id'),
  quantity: integer('quantity').notNull(),
  issuedQuantity: integer('issued_quantity').default(0).notNull(),
  releasedQuantity: integer('released_quantity').default(0).notNull(),
  returnedQuantity: integer('returned_quantity').default(0).notNull(),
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
