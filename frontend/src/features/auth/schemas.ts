import { z } from 'zod';

import type { Schemas } from '@/types/api';

// The server's limits: emails up to 254 characters, passwords up to 72 (bcrypt reads no further).
const email = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email, like name@example.com'));

/** Rules a new password must meet, shown as a checklist while typing. */
export const PASSWORD_RULES = [
  { label: '8+ characters', test: (v: string) => v.length >= 8 },
  { label: 'A letter', test: (v: string) => /\p{L}/u.test(v) },
  { label: 'A number', test: (v: string) => /\d/.test(v) },
] as const;

// `satisfies` makes the compiler fail if these forms drift from the API contract.
export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(72, 'Password is too long'),
}) satisfies z.ZodType<Schemas['LoginRequest']>;

export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Full name is required')
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name must be at most 100 characters')
      .regex(/^\p{L}[\p{L}\p{M} .'-]*$/u, "Use letters and spaces only (. ' - allowed)"),
    email,
    password: z
      .string()
      .min(1, 'Password is required')
      .min(8, 'Password must be at least 8 characters')
      .max(72, 'Password must be at most 72 characters')
      .regex(/\p{L}/u, 'Password must contain a letter')
      .regex(/\d/, 'Password must contain a number'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
    acceptTerms: z.literal(true, { error: 'Please accept the Terms of use and Privacy policy' }),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  }) satisfies z.ZodType<Schemas['RegisterRequest']>;

export type RegisterFormValues = z.infer<typeof registerSchema>;
