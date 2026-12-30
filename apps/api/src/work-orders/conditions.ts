import { isNull, ne, sql } from 'drizzle-orm';
import { workOrders } from './work-orders.tables.js';

// What the Work Order list filters by and the Dashboard counts, written once so that
// the two cannot disagree.

// Past the Promised Date, in the Shop's own calendar, and the repair not finished.
export const isOverdue = (timezone: string) =>
  sql<boolean>`COALESCE(${workOrders.promisedDate} < (now() AT TIME ZONE ${timezone})::date
    AND ${workOrders.status} NOT IN ('COMPLETED', 'CANCELLED', 'DELIVERED'), false)`;

/** The Device is not back with the Customer, which a CANCELLED one is not either. */
export const isOpen = () => ne(workOrders.status, 'DELIVERED');

/** No Technician: the Dashboard's row for nobody. */
export const isUnassigned = () => isNull(workOrders.technicianUserId);
