import { z } from 'zod';
import { requiredText, userRoleSchema } from './common.js';
import { loginIdSchema } from './auth.js';

/** An Owner is created only by signing up a Shop. */
export const invitableRoleSchema = z.enum(['RECEPTIONIST', 'TECHNICIAN']);

export const inviteUserRequestSchema = z.object({
  displayName: requiredText(100),
  loginId: loginIdSchema,
  role: invitableRoleSchema,
});
export type InviteUserRequest = z.infer<typeof inviteUserRequestSchema>;

export const updateUserRequestSchema = z.object({
  displayName: requiredText(100).optional(),
  role: invitableRoleSchema.optional(),
  disabled: z.boolean().optional(),
});
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

export const userStatusSchema = z.enum(['INVITED', 'ACTIVE', 'DISABLED']);

export const userSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  loginId: z.string(),
  role: userRoleSchema,
  status: userStatusSchema,
});
export type User = z.infer<typeof userSchema>;

/** Shown once. Only a hash of the token is kept. */
export const accessLinkSchema = z.object({
  token: z.string(),
  purpose: z.enum(['INVITE', 'RESET']),
  expiresAt: z.iso.datetime(),
});
export type AccessLink = z.infer<typeof accessLinkSchema>;

export const invitedUserSchema = z.object({ user: userSchema, link: accessLinkSchema });
export type InvitedUser = z.infer<typeof invitedUserSchema>;

export const technicianSchema = z.object({ id: z.uuid(), displayName: z.string() });
export type Technician = z.infer<typeof technicianSchema>;
