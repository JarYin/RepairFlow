import { and, sql, type AnyColumn, type SQL } from 'drizzle-orm';

// A day means a day where the Shop is, while every time is stored in UTC.

/** Midnight at the start of that day where the Shop is. */
export const startOfDay = (day: string, timezone: string) =>
  sql`((${day}::date)::timestamp AT TIME ZONE ${timezone})`;

/**
 * Midnight at the end of that day where the Shop is. Found from the next day's date,
 * not by adding 24 hours: a day when the clocks change is not 24 hours long.
 */
const endOfDay = (day: string, timezone: string) =>
  sql`((${day}::date + 1)::timestamp AT TIME ZONE ${timezone})`;

/** `column` is on one of the days `from` to `to`, both included. */
export const onDays = (
  column: AnyColumn,
  { from, to }: { from: string; to: string },
  timezone: string,
): SQL =>
  and(
    sql`${column} >= ${startOfDay(from, timezone)}`,
    sql`${column} < ${endOfDay(to, timezone)}`,
  )!;
