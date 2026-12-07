import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { isActiveQuerySchema, objectIdSchema, searchQuerySchema } from '../../core/http/schemas.js';

export const ReviewSchema = z.object({
  id: z.string(),
  name: z.string(),
  topic: z.string().optional(),
  rating: z.number().int(),
  text: z.string(),
  order: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ReviewDto = z.infer<typeof ReviewSchema>;

export const createReviewSchema = z.object({
  name: z.string().trim().min(2).max(80),
  /** "" clears it when updating. */
  topic: z.string().trim().max(60).optional(),
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().min(10).max(600),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export const updateReviewSchema = createReviewSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;

export const listReviewsQuerySchema = paginationQuerySchema.extend({
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
});
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;

/** Every review id, in the new display order. */
export const reorderReviewsSchema = z.object({
  ids: z
    .array(objectIdSchema)
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'Each review may appear only once'),
});
export type ReorderReviewsInput = z.infer<typeof reorderReviewsSchema>;
