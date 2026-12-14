import { z } from 'zod';

import { emailAddress, orEmpty, personName, phoneNumber } from '@/lib/schemas';

/** A guest writing to support (chat or Contact page form): who they are and their question. */
export const guestSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').pipe(personName),
  phone: phoneNumber,
  email: orEmpty(emailAddress),
  message: z.string().trim().min(1, 'Type your question').max(2000),
});
export type GuestValues = z.infer<typeof guestSchema>;

/** Signed-in patients are already known: only their question is checked. */
export const patientSchema = guestSchema.extend({ name: z.string(), phone: z.string(), email: z.string() });
