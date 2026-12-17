import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  dateOnlySchema,
  isActiveQuerySchema,
  nameRefSchema,
  objectIdSchema,
} from '../../core/http/schemas.js';
import { ANNOUNCEMENT_KINDS } from './announcement.model.js';

/**
 * live: shown now. scheduled: active, its first day still to come. ended: its last day is over
 * (hidden by itself). hidden: switched off.
 */
export const ANNOUNCEMENT_STATES = ['live', 'scheduled', 'ended', 'hidden'] as const;

export const AnnouncementSchema = z.object({
  id: z.string(),
  kind: z.enum(ANNOUNCEMENT_KINDS),
  title: z.string(),
  description: z.string().optional(),
  /** Absolute (Cloudinary) or relative to the API base ("/media/announcements/…"). */
  imageUrl: z.string().optional(),
  badge: z.string().optional(),
  ctaLink: z.string().optional(),
  ctaLabel: z.string().optional(),
  /** Missing: every branch. */
  branch: nameRefSchema.optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  order: z.number().int(),
  isActive: z.boolean(),
  state: z.enum(ANNOUNCEMENT_STATES),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AnnouncementDto = z.infer<typeof AnnouncementSchema>;

/** A page of this site ("/tests?search=…") or an http(s) address. */
const linkSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) => v === '' || (/^\/(?!\/)/.test(v) && !/\s/.test(v)) || /^https?:\/\/[^\s]+$/i.test(v),
    'Use a page of this site (starting with /) or a full address starting with https://',
  );

/** "" clears an optional field when updating. */
const optionalText = (max: number) => z.string().trim().max(max).optional();
const fields = {
  title: z.string().trim().min(2, 'Give it a title').max(100),
  description: optionalText(300),
  badge: optionalText(24),
  ctaLink: linkSchema.optional(),
  ctaLabel: optionalText(30),
  /** "" or missing: every branch. */
  branchId: z.union([objectIdSchema, z.literal('')]).optional(),
  startDate: z.union([dateOnlySchema, z.literal('')]).optional(),
  endDate: z.union([dateOnlySchema, z.literal('')]).optional(),
};

const datesInOrder = (v: { startDate?: string; endDate?: string }) =>
  !v.startDate || !v.endDate || v.startDate <= v.endDate;
const datesIssue = { path: ['endDate'], message: 'The last day must be on or after the first day' };

export const createAnnouncementSchema = z
  .object({ kind: z.enum(ANNOUNCEMENT_KINDS), ...fields, isActive: z.boolean().optional() })
  .refine(datesInOrder, datesIssue);
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;

export const updateAnnouncementSchema = z
  .object({
    kind: z.enum(ANNOUNCEMENT_KINDS).optional(),
    ...fields,
    title: fields.title.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(datesInOrder, datesIssue);
export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementSchema>;

export const listAnnouncementsQuerySchema = paginationQuerySchema.extend({
  kind: z.enum(ANNOUNCEMENT_KINDS).optional(),
  isActive: isActiveQuerySchema,
  /** Public: what this branch's visitors see (items for every branch, and this one's). */
  branchId: objectIdSchema.optional(),
  /**
   * live (default): what visitors see now. all: every item in any state, filtered by the rest
   * (staff who manage website content only; others always get live).
   */
  scope: z.enum(['live', 'all']).default('live'),
});
export type ListAnnouncementsQuery = z.infer<typeof listAnnouncementsQuerySchema>;

/** Every id of one kind, in the new display order. */
export const reorderAnnouncementsSchema = z.object({
  kind: z.enum(ANNOUNCEMENT_KINDS),
  ids: z
    .array(objectIdSchema)
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, 'Each item may appear only once'),
});
export type ReorderAnnouncementsInput = z.infer<typeof reorderAnnouncementsSchema>;
