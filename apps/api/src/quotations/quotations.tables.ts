import {
  decisionChannelSchema,
  quotationItemKindSchema,
  quotationStatusSchema,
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

const quotationStatus = pgEnum(
  'quotation_status',
  values(quotationStatusSchema),
);
const quotationItemKind = pgEnum(
  'quotation_item_kind',
  values(quotationItemKindSchema),
);
const decisionChannel = pgEnum(
  'decision_channel',
  values(decisionChannelSchema),
);

export const quotations = pgTable('quotations', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  workOrderId: uuid('work_order_id').notNull(),
  status: quotationStatus('status').default('SENT').notNull(),
  supersededByQuotationId: uuid('superseded_by_quotation_id'),
  totalSatang: integer('total_satang').notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  rejectedAt: timestamp('rejected_at', { withTimezone: true }),
  rejectedRecordedByUserId: uuid('rejected_recorded_by_user_id'),
  rejectionChannel: decisionChannel('rejection_channel'),
  createdByUserId: uuid('created_by_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .default(sql`clock_timestamp()`)
    .notNull(),
});

export const quotationItems = pgTable('quotation_items', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  quotationId: uuid('quotation_id').notNull(),
  kind: quotationItemKind('kind').notNull(),
  partId: uuid('part_id'),
  description: text('description').notNull(),
  quantity: integer('quantity').notNull(),
  unitPriceSatang: integer('unit_price_satang').notNull(),
});

export const approvals = pgTable('approvals', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  quotationId: uuid('quotation_id').notNull(),
  decidedByCustomerId: uuid('decided_by_customer_id').notNull(),
  channel: decisionChannel('channel').notNull(),
  recordedByUserId: uuid('recorded_by_user_id'),
  decidedAt: timestamp('decided_at', { withTimezone: true })
    .default(sql`clock_timestamp()`)
    .notNull(),
});
