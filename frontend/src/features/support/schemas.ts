import { z } from 'zod';

/** A guest writing to support (chat or Contact page form): who they are and their question. */
export const guestSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number'),
  email: z.union([z.literal(''), z.email('Enter a valid email')]),
  message: z.string().trim().min(1, 'Type your question').max(2000),
});
export type GuestValues = z.infer<typeof guestSchema>;

/** Signed-in patients are already known: only their question is checked. */
export const patientSchema = guestSchema.extend({ name: z.string(), phone: z.string(), email: z.string() });
