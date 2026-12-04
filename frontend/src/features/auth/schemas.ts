import { z } from 'zod';

import type { Schemas } from '@/types/api';

// `satisfies` makes the compiler fail if these forms drift from the API contract.
export const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email')),
  password: z.string().min(1, 'Password is required'),
}) satisfies z.ZodType<Schemas['LoginRequest']>;

export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email')),
    password: z.string().min(8, 'Password must be at least 8 characters').max(72),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  }) satisfies z.ZodType<Schemas['RegisterRequest']>;

export type RegisterFormValues = z.infer<typeof registerSchema>;
