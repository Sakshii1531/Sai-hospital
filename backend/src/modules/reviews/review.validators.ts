import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  isActiveQuerySchema,
  nameRefSchema,
  objectIdSchema,
  searchQuerySchema,
} from '../../core/http/schemas.js';
import { REVIEW_KINDS, REVIEW_SERVICES, REVIEW_SOURCES } from './review.model.js';

/** Where a patient's review came from and what it is about (staff only). */
const ReviewDetailsSchema = z.object({
  source: z.enum(REVIEW_SOURCES),
  /** Patients' reviews: waiting for staff to publish or hide it. */
  pending: z.boolean(),
  /** Patients' reviews: they agreed to show it on the website. */
  showOnWebsite: z.boolean(),
  patient: nameRefSchema.optional(),
  booking: z
    .object({ kind: z.enum(REVIEW_KINDS), id: z.string(), ref: z.string(), completedAt: z.string() })
    .optional(),
  service: z.enum(REVIEW_SERVICES).optional(),
  doctor: nameRefSchema.optional(),
  branch: nameRefSchema.optional(),
  department: z.string().optional(),
  tests: z.array(z.string()).optional(),
  moderatedAt: z.string().optional(),
});

/** A review. The website gets the shown fields only; staff who manage content also get the details. */
export const ReviewSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    topic: z.string().optional(),
    rating: z.number().int(),
    text: z.string().optional(),
    order: z.number().int(),
    isActive: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .extend(ReviewDetailsSchema.partial().shape);
export type ReviewDto = z.infer<typeof ReviewSchema>;

export const createReviewSchema = z.object({
  name: z.string().trim().min(2).max(80),
  /** "" clears it when updating. */
  topic: z.string().trim().max(60).optional(),
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().min(10).max(600),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

/** Staff can change their own reviews; patients' reviews can only be published, hidden or removed. */
export const updateReviewSchema = createReviewSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;

export const listReviewsQuerySchema = paginationQuerySchema.extend({
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
  /** Staff: who wrote them. */
  source: z.enum(REVIEW_SOURCES).optional(),
  /** Staff: "true" for patients' reviews still to look at. */
  pending: z.stringbool().optional(),
  service: z.enum(REVIEW_SERVICES).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  doctorId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
});
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;

/** Every review shown on the website, in the new display order. */
export const reorderReviewsSchema = z.object({
  ids: z
    .array(objectIdSchema)
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'Each review may appear only once'),
});
export type ReorderReviewsInput = z.infer<typeof reorderReviewsSchema>;

// ── Patients reviewing their own bookings ─────────────────────────────────────

const ratingSchema = z.number().int().min(1, 'Choose 1 to 5 stars').max(5, 'Choose 1 to 5 stars');
/** "" removes the comment when editing. */
const commentSchema = z.string().trim().max(500, 'Keep it under 500 characters');

export const writeReviewSchema = z.object({
  kind: z.enum(REVIEW_KINDS),
  bookingId: objectIdSchema,
  rating: ratingSchema,
  comment: commentSchema.optional(),
  /** Let the hospital show it (with the first name and initial only) on its website. */
  showOnWebsite: z.boolean().default(true),
});
export type WriteReviewInput = z.infer<typeof writeReviewSchema>;

export const editReviewSchema = z
  .object({ rating: ratingSchema, comment: commentSchema, showOnWebsite: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type EditReviewInput = z.infer<typeof editReviewSchema>;

/** A patient's own review, with what it is about and whether it can still be changed. */
export const MyReviewSchema = z.object({
  id: z.string(),
  kind: z.enum(REVIEW_KINDS),
  bookingId: z.string(),
  bookingRef: z.string(),
  service: z.enum(REVIEW_SERVICES),
  /** The doctor, or the tests, it is about. */
  about: z.string(),
  branch: z.string().optional(),
  rating: z.number().int(),
  comment: z.string().optional(),
  showOnWebsite: z.boolean(),
  /** pending: staff haven't looked yet · published: on the website · private: seen by the hospital only. */
  status: z.enum(['pending', 'published', 'private']),
  /** Until when it can be changed; missing once it can't. */
  editableUntil: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MyReviewDto = z.infer<typeof MyReviewSchema>;
