import { paymentMethodSchema } from '@repairflow/contracts';
import { sql } from 'drizzle-orm';
import { integer, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

// Zod types `options` as an array, and Drizzle asks for one that is never empty.
const values = <T extends string>({ options }: { options: T[] }) =>
  options as [T, ...T[]];

const paymentMethod = pgEnum('payment_method', values(paymentMethodSchema));

export const payments = pgTable('payments', {
  shopId: uuid('shop_id').notNull(),
  id: uuid('id').defaultRandom().notNull(),
  workOrderId: uuid('work_order_id').notNull(),
  amountSatang: integer('amount_satang').notNull(),
  method: paymentMethod('method').notNull(),
  receivedByUserId: uuid('received_by_user_id').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true })
    .default(sql`clock_timestamp()`)
    .notNull(),
});
