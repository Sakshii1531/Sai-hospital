import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const idParamsSchema = z.object({ id: objectIdSchema });
export type IdParams = z.infer<typeof idParamsSchema>;

/** Trims and lowercases before validating, so lookups are case-insensitive. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Invalid email address'));
