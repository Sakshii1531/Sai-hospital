import { z } from 'zod';

import { birthDateSchema, personNameSchema, phoneSchema } from '../../core/http/schemas.js';
import { hospitalToday } from '../../core/time/hospital-time.js';

export const MAX_AGE = 130;

/** Full years between a date of birth and a day, both "YYYY-MM-DD". */
export function ageOn(dateOfBirth: string, day = hospitalToday()) {
  const years = Number(day.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return day.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

export const ageSchema = z.number().int('Enter the age in full years').min(0).max(MAX_AGE);

export const IntakeSchema = z.object({
  name: z.string(),
  fatherName: z.string(),
  age: z.number().int(),
  dateOfBirth: z.string().optional(),
  phone: z.string(),
  address: z.string(),
  illness: z.string(),
});

/** The first step of the booking form. The date of birth is optional; when given, the age comes from it. */
export const intakeSchema = z
  .object({
    name: personNameSchema,
    fatherName: personNameSchema,
    age: ageSchema,
    dateOfBirth: birthDateSchema.optional(),
    phone: phoneSchema,
    address: z.string().trim().min(5, 'Enter the full address').max(300),
    illness: z.string().trim().min(3, 'Describe the illness or symptoms').max(500),
  })
  .transform((v) => (v.dateOfBirth ? { ...v, age: ageOn(v.dateOfBirth) } : v));

/** Identifies one visitor's run through the booking form (random, made by the browser). */
export const bookingSessionSchema = z.string().regex(/^[\w-]{16,64}$/, 'Invalid session');
