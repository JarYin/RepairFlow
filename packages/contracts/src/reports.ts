import { z } from 'zod';
import { calendarDaySchema, givenTogether, inOrder } from './common.js';
import { satangSchema } from './inventory.js';
import { paymentMethodSchema } from './payments.js';
import { technicianSchema } from './users.js';
import { workOrderStatusSchema } from './work-orders.js';

export const reportRangeSchema = z.enum(['THIS_MONTH', 'LAST_MONTH']);
export type ReportRange = z.infer<typeof reportRangeSchema>;

/**
 * A named month, or two days of one's own, both included. With neither it is this
 * month. Days and months are those of the Shop's calendar, so the API works them out.
 */
export const reportPeriodQuerySchema = z
  .object({
    range: reportRangeSchema.optional(),
    from: calendarDaySchema.optional(),
    to: calendarDaySchema.optional(),
  })
  .refine(givenTogether, {
    path: ['from'],
    message: 'from and to are given together',
  })
  .refine(({ range, from, to }) => range === undefined || (from === undefined && to === undefined), {
    path: ['range'],
    message: 'range is not given with from and to',
  })
  .refine(inOrder, {
    path: ['from'],
    message: 'from is after to',
  });
export type ReportPeriodQuery = z.infer<typeof reportPeriodQuerySchema>;

// The days used and the Shop's timezone, which the browser may not be in.
const period = { from: z.iso.date(), to: z.iso.date(), timezone: z.string() };

export const dashboardSchema = z.object({
  ...period,
  // As things are now, whatever the range.
  workOrdersByStatus: z.record(workOrderStatusSchema, z.number().int()),
  overdue: z.number().int(),
  // Not yet DELIVERED. Only those with work; the unassigned have a null technician.
  openByTechnician: z.array(
    z.object({ technician: technicianSchema.nullable(), open: z.number().int() }),
  ),
  // These three are of the range. The average is null when nothing was COMPLETED in it.
  averageRepairSeconds: z.number().int().nullable(),
  revenueSatang: z.number().int(),
  repairDamageCostSatang: z.number().int(),
});
export type Dashboard = z.infer<typeof dashboardSchema>;

// The rows behind a number of the Dashboard, a page at a time. The figure is that of the
// whole period, not of the page.

/** The same period as the Dashboard takes, and a page of it. */
export const reportRowsQuerySchema = reportPeriodQuerySchema.safeExtend({
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export type ReportRowsQuery = z.infer<typeof reportRowsQuerySchema>;

const workOrderRef = z.object({ id: z.uuid(), number: z.number().int() });
const page = { total: z.number().int(), page: z.number().int(), pageSize: z.number().int() };

export const revenuePageSchema = z.object({
  ...period,
  // The Payments received in the period, newest first.
  items: z.array(
    z.object({
      id: z.uuid(),
      receivedAt: z.iso.datetime(),
      workOrder: workOrderRef,
      amountSatang: satangSchema,
      method: paymentMethodSchema,
      receivedBy: z.string(),
    }),
  ),
  revenueSatang: z.number().int(),
  ...page,
});
export type RevenuePage = z.infer<typeof revenuePageSchema>;

export const repairTimePageSchema = z.object({
  ...period,
  // The repairs COMPLETED in the period, the last one first.
  items: z.array(
    z.object({
      workOrder: workOrderRef,
      receivedAt: z.iso.datetime(),
      completedAt: z.iso.datetime(),
      repairSeconds: z.number().int(),
    }),
  ),
  // Of repairSeconds, rounded. Null when nothing was COMPLETED.
  averageRepairSeconds: z.number().int().nullable(),
  ...page,
});
export type RepairTimePage = z.infer<typeof repairTimePageSchema>;
