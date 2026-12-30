import type { DefectReason } from '@repairflow/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { onDays } from '../shop-time.js';
import { stockMovements } from './inventory.tables.js';

// What the Stock Movement history filters by and the Dashboard adds up, written once so
// that the two cannot disagree.

/** Only MARK_DEFECTIVE says why a Part is defective. */
export const markedDefective = (reason: DefectReason) =>
  and(
    eq(stockMovements.type, 'MARK_DEFECTIVE'),
    eq(stockMovements.defectReason, reason),
  )!;

export const movedOnDays = (
  days: { from: string; to: string },
  timezone: string,
) => onDays(stockMovements.createdAt, days, timezone);

/**
 * Quantity times unit cost of the movements selected, those with no cost adding nothing.
 * Wider than the integer columns, so it arrives from pg as text.
 */
export const totalCost = sql`coalesce(sum(${stockMovements.quantity}::bigint
  * ${stockMovements.unitCostSatang}), 0)`.mapWith(Number);
