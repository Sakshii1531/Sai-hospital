import { z } from 'zod';

import { emailSchema, personNameSchema } from '../../core/http/schemas.js';
import { parseMobile } from '../../core/mobile.js';
import { AccessSchema } from '../roles/index.js';
import { UserSchema } from '../users/index.js';

// bcrypt only uses the first 72 bytes
const newPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password is too long');

/**
 * A mobile number: Indian, in any common spelling ("98765 43210", "+91-98765-43210",
 * "098765 43210"), or with the code of another supported country ("+1 415 555 0100").
 */
export const mobileSchema = z
  .string()
  .trim()
  .max(20)
  .transform((v, ctx) => {
    const mobile = parseMobile(v);
    if (mobile) return mobile;
    ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit mobile number' });
    return z.NEVER;
  });

/** Patients: step 1, text a code to this mobile. */
export const requestOtpSchema = z.object({ mobile: mobileSchema });
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;

/** Patients: step 2, the code from the text. */
export const verifyOtpSchema = z.object({
  mobile: mobileSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
});
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

/** Patients, new number only: step 3, who they are, and agreeing to the terms. */
export const completeSignupSchema = z.object({
  signupToken: z.string().min(20).max(200),
  name: personNameSchema,
  /** Optional: for receipts and updates by email. */
  email: emailSchema.optional(),
  /** The Terms of use and Privacy policy must be accepted to sign up. */
  acceptTerms: z.literal(true, { error: 'Please accept the Terms of use and Privacy policy' }),
});
export type CompleteSignupInput = z.infer<typeof completeSignupSchema>;

export const OtpSentSchema = z.object({
  /** The number the code went to, e.g. "+91 98765 43210". */
  mobile: z.string(),
  expiresInSeconds: z.number().int(),
  /** When "Resend code" may be used. */
  resendInSeconds: z.number().int(),
  /** Development only (no SMS gateway set up yet): the code itself. */
  devCode: z.string().optional(),
});

/** Staff sign in to the admin panel with their email and password. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(72),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(72),
    newPassword: newPasswordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Choose a password different from the current one',
    path: ['newPassword'],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(20, 'This reset link is not valid').max(200),
  newPassword: newPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const AuthResultSchema = z.object({
  user: UserSchema,
  /** Admin-panel accounts: their role and its permissions, as carried in the access token. */
  access: AccessSchema,
  accessToken: z.string(),
});

/** Step 2's answer: signed in (a known number), or a new number that still needs a name. */
export const VerifyOtpResultSchema = z.discriminatedUnion('status', [
  AuthResultSchema.extend({ status: z.literal('signed_in') }),
  z.object({
    status: z.literal('new_user'),
    /** Send it with the name to POST /auth/otp/complete-signup (valid 15 minutes, once). */
    signupToken: z.string(),
    mobile: z.string(),
  }),
]);
