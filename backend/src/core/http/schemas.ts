import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const idParamsSchema = z.object({ id: objectIdSchema });
export type IdParams = z.infer<typeof idParamsSchema>;

/** Trims and lowercases before validating, so lookups are case-insensitive. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Invalid email address'));

/** 24-hour clock time, e.g. "09:30". */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24-hour)');

/** Calendar date in the hospital's timezone, e.g. "2026-12-09". */
export const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/** `?isActive=true|false` on list endpoints. Only admins may see inactive records. */
export const isActiveQuerySchema = z.stringbool().optional();

/** Money in whole rupees. */
export const amountSchema = z.number().int().min(0).max(10_000_000);

export const nameRefSchema = z.object({ id: z.string(), name: z.string() });

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[\d\s-]{7,20}$/, 'Invalid phone number');

export const searchQuerySchema = z.string().trim().min(1).max(100).optional();
