import { z } from 'zod';

export const apiErrorSchema = z.object({
  statusCode: z.number(),
  message: z.string(),
  code: z.string().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export const userRoleSchema = z.enum(['OWNER', 'RECEPTIONIST', 'TECHNICIAN', 'CUSTOMER']);
export type UserRole = z.infer<typeof userRoleSchema>;

/** Text a person types: trimmed, and not empty once trimmed. */
export const requiredText = (max: number) => z.string().trim().min(1).max(max);

/** A day of a calendar. The database has no year 0. */
export const calendarDaySchema = z.iso
  .date()
  .refine((value) => !value.startsWith('0000'), 'Invalid date');

// Two days asked for as a range, both included.
type DayRange = { from?: string; to?: string };
export const givenTogether = ({ from, to }: DayRange) => (from === undefined) === (to === undefined);
export const inOrder = ({ from, to }: DayRange) =>
  from === undefined || to === undefined || from <= to;

/**
 * The header naming one attempt at a change that must not happen twice. A client makes
 * a new key for each thing it means to do, and sends it again when it sends that again.
 */
export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const idempotencyKeySchema = z.string().min(1).max(200);
