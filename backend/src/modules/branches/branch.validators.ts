import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { isActiveQuerySchema, phoneSchema, searchQuerySchema } from '../../core/http/schemas.js';

export const BranchSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  address: z.string(),
  city: z.string(),
  phone: z.string(),
  /** null until an admin sets the branch's location. */
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  /** The fallback when the patient's location isn't known. */
  isPrimary: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BranchDto = z.infer<typeof BranchSchema>;

/** Half a location is no location: both set, both cleared (null) or neither sent. */
const hasWholeLocation = (v: { latitude?: number | null; longitude?: number | null }) =>
  typeof v.latitude === typeof v.longitude;
const wholeLocation = {
  message: 'Enter both latitude and longitude, or leave both empty',
  path: ['longitude'],
};

const branchFields = z.object({
  name: z.string().trim().min(2).max(100),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,12}$/, '2–12 letters, digits or dashes'),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(60),
  phone: phoneSchema,
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  isPrimary: z.boolean().optional(),
});

export const createBranchSchema = branchFields.refine(hasWholeLocation, wholeLocation);
export type CreateBranchInput = z.infer<typeof createBranchSchema>;

export const updateBranchSchema = branchFields
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(hasWholeLocation, wholeLocation);
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

export const listBranchesQuerySchema = paginationQuerySchema.extend({
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
});
export type ListBranchesQuery = z.infer<typeof listBranchesQuerySchema>;
