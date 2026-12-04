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
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BranchDto = z.infer<typeof BranchSchema>;

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,12}$/, '2–12 letters, digits or dashes'),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(60),
  phone: phoneSchema,
});
export type CreateBranchInput = z.infer<typeof createBranchSchema>;

export const updateBranchSchema = createBranchSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

export const listBranchesQuerySchema = paginationQuerySchema.extend({
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
});
export type ListBranchesQuery = z.infer<typeof listBranchesQuerySchema>;
