import { z } from 'zod';

import { emailAddress as email, orEmpty, personName } from '@/lib/schemas';
import type { Schemas } from '@/types/api';

// Patients sign in with their mobile and a texted code; only staff use email and password.
// `satisfies` makes the compiler fail if these forms drift from the API contract.
export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(72, 'Password is too long'),
}) satisfies z.ZodType<Schemas['LoginRequest']>;

export type LoginFormValues = z.infer<typeof loginSchema>;

/** The country and the 10 digits of a mobile. Indian mobiles start with 6 to 9. */
export const mobileFormSchema = z
  .object({ country: z.string(), mobile: z.string().min(1, 'Enter your mobile number') })
  .refine((v) => !v.mobile || (v.country === 'IN' ? /^[6-9]\d{9}$/ : /^[1-9]\d{9}$/).test(v.mobile), {
    path: ['mobile'],
    message: 'Enter a valid 10-digit mobile number',
  });
export type MobileFormValues = z.infer<typeof mobileFormSchema>;

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code');

/** A new patient after the code: who they are, an optional email, and the terms. */
export const signupDetailsSchema = z.object({
  name: personName,
  email: orEmpty(email),
  acceptTerms: z.literal(true, { error: 'Please accept the Terms of use and Privacy policy' }),
});
export type SignupDetailsValues = z.input<typeof signupDetailsSchema>;
