import { z } from 'zod';

/** Optional text input: '' becomes undefined so it's left out of the request. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || undefined);

/** Number input registered with `valueAsNumber` (empty → NaN → "Required"). */
export const requiredNumber = (min: number, max: number) =>
  z.number({ error: 'Required' }).int('Whole numbers only').min(min).max(max);
