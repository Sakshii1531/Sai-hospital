import { z } from 'zod';

import { hospitalToday } from './hospital-date';
import './zod-messages';

// The form side of the API's shared rules (backend `core/http/schemas.ts`): keep the two in step.

/** Optional text input: '' becomes undefined so it's left out of the request. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || undefined);

/** Optional text that can be emptied: '' is sent, which clears the saved value. */
export const clearableText = (max: number) => z.string().trim().max(max);

/**
 * A number whose message for an empty box is `empty`. Passing a plain `error` string instead would
 * also replace the min and max messages, so a value over the limit would say "Required".
 */
export const numberField = (empty = 'Required') =>
  z.number({ error: (issue) => (issue.code === 'invalid_type' ? empty : undefined) });

/** Number input registered with `valueAsNumber` (empty → NaN → "Required"). */
export const requiredNumber = (min: number, max: number) =>
  numberField().int('Whole numbers only').min(min).max(max);

/** '' (left empty), or a value that passes the schema. */
export const orEmpty = <T extends z.ZodType<string, string>>(schema: T) =>
  z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      if (value === '') return;
      const issue = schema.safeParse(value).error?.issues[0];
      if (issue) ctx.addIssue({ code: 'custom', message: issue.message });
    });

/** A person's name: letters in any script, with spaces and . ' - */
export const personName = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name must be at most 100 characters')
  .regex(/^\p{L}[\p{L}\p{M} .'-]*$/u, "Use letters and spaces only (. ' - allowed)");

/** A short name or title (branch, department, test…): must hold a letter. */
export const titleText = (min: number, max: number) =>
  z.string().trim().min(1, 'Required').min(min).max(max).regex(/\p{L}/u, 'Use at least one letter');

/** 7 to 15 digits, with an optional +, spaces and dashes. */
export const phoneNumber = z
  .string()
  .trim()
  .min(1, 'Phone number is required')
  .max(20, 'Enter a valid phone number')
  .refine((v) => {
    const digits = v.replace(/\D/g, '').length;
    return /^\+?[\d\s-]+$/.test(v) && digits >= 7 && digits <= 15;
  }, 'Enter a valid phone number');

export const emailAddress = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email, like name@example.com'));

/** A new password (bcrypt reads no further than 72 bytes). */
export const newPassword = z
  .string()
  .min(1, 'Password is required')
  .min(8, 'At least 8 characters')
  .max(72, 'Password is too long');

/** False for dates that don't exist, such as 2026-02-30. */
const isRealDate = (v: string) => {
  const date = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v;
};

/** A date input's value: a date that exists. */
export const dateText = z.string().min(1, 'Choose a date').refine(isRealDate, 'Enter a real date');

/** From BirthDateField, which holds only a year ("1990--") when that came from an age. */
export const birthDate = z
  .string()
  .min(1, 'Choose the date of birth')
  .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v), 'Choose the day, month and year')
  .refine(isRealDate, 'Enter a real date')
  .refine((v) => v >= '1900-01-01', 'Enter a real date of birth')
  .refine((v) => v <= hospitalToday(), 'Date of birth cannot be in the future');

export const timeText = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time');

export const pincodeText = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');

/** Whole rupees typed in a text/number box kept as a string, e.g. a refund. */
export const rupeesUpTo = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(1, 'Enter the amount')
    .transform(Number)
    .pipe(
      numberField('Enter the amount')
        .int('Whole rupees only')
        .min(min, `At least ₹${min}`)
        .max(max, `At most ₹${max}`),
    );

/** A reason someone else will read: required. */
export const requiredReason = z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(300);
