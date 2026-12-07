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
