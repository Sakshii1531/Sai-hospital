import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { isActiveQuerySchema, objectIdSchema, searchQuerySchema } from '../../core/http/schemas.js';

export const FaqSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  order: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type FaqDto = z.infer<typeof FaqSchema>;

export const createFaqSchema = z.object({
  question: z.string().trim().min(5).max(200),
  answer: z.string().trim().min(2).max(2000),
});
export type CreateFaqInput = z.infer<typeof createFaqSchema>;

export const updateFaqSchema = createFaqSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateFaqInput = z.infer<typeof updateFaqSchema>;

export const listFaqsQuerySchema = paginationQuerySchema.extend({
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
});
export type ListFaqsQuery = z.infer<typeof listFaqsQuerySchema>;

/** Every FAQ id, in the new display order. */
export const reorderFaqsSchema = z.object({
  ids: z
    .array(objectIdSchema)
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'Each FAQ may appear only once'),
});
export type ReorderFaqsInput = z.infer<typeof reorderFaqsSchema>;
