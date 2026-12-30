import { and, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { stockMovements } from '../inventory/inventory.tables.js';
import { payments } from '../payments/payments.tables.js';
import { onDays } from '../shop-time.js';
import { statusHistory } from '../work-orders/work-orders.tables.js';

// Which rows each number of the Dashboard is made of. A number and the list of the
// rows behind it both use these, so that the list adds up to the number.
// What is true of a Work Order now is in work-orders/conditions.ts, which the Work
// Order list filters by.

export interface Period {
  /** Calendar days where the Shop is, both included. */
  from: string;
  to: string;
  timezone: string;
}

/** Revenue: what was received in the period, whatever became of the Work Order. */
export const revenuePayments = (period: Period) =>
  onDays(payments.receivedAt, period, period.timezone);

/** Repair Damage cost: not Store Damage, not DOA. */
export const repairDamageMovements = (period: Period) =>
  and(
    eq(stockMovements.type, 'MARK_DEFECTIVE'),
    eq(stockMovements.defectReason, 'REPAIR_DAMAGE'),
    onDays(stockMovements.createdAt, period, period.timezone),
  )!;

// A repair is timed between two entries of one Work Order's Status History.
export const received = alias(statusHistory, 'received');
export const completed = alias(statusHistory, 'completed');

export const receivedOfCompleted = and(
  eq(received.workOrderId, completed.workOrderId),
  eq(received.toStatus, 'RECEIVED'),
)!;

/**
 * Repairs that were COMPLETED in the period, DELIVERED since or not. A CANCELLED Work
 * Order was never COMPLETED, and cannot be cancelled after it was.
 */
export const completedRepairs = (period: Period) =>
  and(
    eq(completed.toStatus, 'COMPLETED'),
    onDays(completed.changedAt, period, period.timezone),
  )!;
