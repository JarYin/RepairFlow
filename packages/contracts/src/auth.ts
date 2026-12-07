import { z } from 'zod';
import { requiredText, userRoleSchema } from './common.js';

export const shopSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, 'ใช้ a-z, 0-9 และขีด ยาว 3–40 ตัว');

// Compared without case, so "Somsri" and "somsri" are the same User.
export const loginIdSchema = z.string().trim().toLowerCase().min(3).max(64);

export const passwordSchema = z.string().min(10, 'อย่างน้อย 10 ตัวอักษร').max(128);

export const signupRequestSchema = z.object({
  shopName: requiredText(100),
  shopSlug: shopSlugSchema,
  ownerName: requiredText(100),
  loginId: loginIdSchema,
  password: passwordSchema,
});
export type SignupRequest = z.infer<typeof signupRequestSchema>;

export const loginRequestSchema = z.object({
  shopSlug: shopSlugSchema,
  loginId: loginIdSchema,
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Accepting an invite or reset link. */
export const useAccessLinkRequestSchema = z.object({
  shopSlug: shopSlugSchema,
  token: z.string().min(1).max(200),
  password: passwordSchema,
});
export type UseAccessLinkRequest = z.infer<typeof useAccessLinkRequestSchema>;

export const recoverRequestSchema = z.object({
  shopSlug: shopSlugSchema,
  loginId: loginIdSchema,
  recoveryCode: z.string().trim().min(1).max(64),
  password: passwordSchema,
});
export type RecoverRequest = z.infer<typeof recoverRequestSchema>;

export const regenerateRecoveryCodesRequestSchema = z.object({
  password: z.string().min(1).max(128),
});

export const meSchema = z.object({
  user: z.object({
    id: z.uuid(),
    displayName: z.string(),
    loginId: z.string(),
    role: userRoleSchema,
  }),
  shop: z.object({ id: z.uuid(), name: z.string(), slug: z.string() }),
});
export type Me = z.infer<typeof meSchema>;

export const recoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });

export const signupResponseSchema = meSchema.extend(recoveryCodesSchema.shape);
export type SignupResponse = z.infer<typeof signupResponseSchema>;

/** The name of the cookie holding the CSRF token, and of the header that echoes it. */
export const CSRF_COOKIE = 'rf_csrf';
export const CSRF_HEADER = 'x-csrf-token';
