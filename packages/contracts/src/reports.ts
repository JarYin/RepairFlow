import { z } from 'zod';
import { technicianSchema } from './users.js';
import { workOrderStatusSchema } from './work-orders.js';

export const reportRangeSchema = z.enum(['THIS_MONTH', 'LAST_MONTH']);
export type ReportRange = z.infer<typeof reportRangeSchema>;

// The database has no year 0.
const day = z.iso.date().refine((value) => !value.startsWith('0000'), 'Invalid date');

/**
 * A named month, or two days of one's own, both included. With neither it is this
 * month. Days and months are those of the Shop's calendar, so the API works them out.
 */
export const reportPeriodQuerySchema = z
  .object({ range: reportRangeSchema.optional(), from: day.optional(), to: day.optional() })
  .refine(({ from, to }) => (from === undefined) === (to === undefined), {
    path: ['from'],
    message: 'from and to are given together',
  })
  .refine(({ range, from, to }) => range === undefined || (from === undefined && to === undefined), {
    path: ['range'],
    message: 'range is not given with from and to',
  })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    path: ['from'],
    message: 'from is after to',
  });
export type ReportPeriodQuery = z.infer<typeof reportPeriodQuerySchema>;

export const dashboardSchema = z.object({
  // The days used and the Shop's timezone, which the browser may not be in.
  from: z.iso.date(),
  to: z.iso.date(),
  timezone: z.string(),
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
