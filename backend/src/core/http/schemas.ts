import { z } from 'zod';

import { hospitalToday } from '../time/hospital-time.js';
import './validation-messages.js';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const idParamsSchema = z.object({ id: objectIdSchema });
export type IdParams = z.infer<typeof idParamsSchema>;

/** Trims and lowercases before validating, so lookups are case-insensitive. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Invalid email address'));

/** False for dates that don't exist, such as 2026-02-30. */
function isCalendarDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** 24-hour clock time, e.g. "09:30". */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24-hour)');

/** Calendar date in the hospital's timezone, e.g. "2026-12-09". */
export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine(isCalendarDate, 'Enter a real date');

/** A date of birth: a real date from 1900 up to today (hospital time). */
export const birthDateSchema = dateOnlySchema
  .refine((v) => v >= '1900-01-01', 'Enter a real date of birth')
  .refine((v) => v <= hospitalToday(), 'Date of birth cannot be in the future');

/** A person's name: letters in any script, with spaces and . ' - */
export const personNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter the full name (at least 2 characters)')
  .max(100)
  .regex(/^\p{L}[\p{L}\p{M} .'-]*$/u, "Use letters and spaces only (. ' - allowed)");

/** A short name or title (branch, department, test…): must hold a letter, so "123" or "--" is refused. */
export const titleSchema = (min: number, max: number) =>
  z.string().trim().min(min).max(max).regex(/\p{L}/u, 'Use at least one letter');

/** `?isActive=true|false` on list endpoints. Only admins may see inactive records. */
export const isActiveQuerySchema = z.stringbool().optional();

/** Money in whole rupees. */
export const amountSchema = z.number().int().min(0).max(10_000_000);

export const nameRefSchema = z.object({ id: z.string(), name: z.string() });

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[\d\s-]{7,20}$/, 'Enter a valid phone number')
  .refine((v) => {
    const digits = v.replace(/\D/g, '').length;
    return digits >= 7 && digits <= 15;
  }, 'Enter a valid phone number');

/** An inclusive date range, when both ends are given. */
export const isDateRange = (q: { from?: string; to?: string }) => !q.from || !q.to || q.from <= q.to;
export const dateRangeIssue = { path: ['to'], message: '"to" must not be before "from"' };

export const searchQuerySchema = z.string().trim().min(1).max(100).optional();
