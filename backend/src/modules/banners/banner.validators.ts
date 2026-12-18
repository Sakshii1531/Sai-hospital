import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { isActiveQuerySchema, objectIdSchema } from '../../core/http/schemas.js';

export const BannerSchema = z.object({
  id: z.string(),
  /** Absolute (Cloudinary) or relative to the API base ("/media/banners/…"). */
  imageUrl: z.string(),
  /** The phone version of the picture, when one was uploaded. */
  mobileImageUrl: z.string().optional(),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  link: z.string().optional(),
  order: z.number().int(),
  isActive: z.boolean(),
  /** Also on the desktop website's home page (phones and tablets always show active banners). */
  showOnDesktop: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BannerDto = z.infer<typeof BannerSchema>;

/** A page of this site ("/doctors?departmentId=…") or an http(s) address. */
const linkSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) => v === '' || (/^\/(?!\/)/.test(v) && !/\s/.test(v)) || /^https?:\/\/[^\s]+$/i.test(v),
    'Use a page of this site (starting with /) or a full address starting with https://',
  );

/** Text fields; "" clears one when updating. */
const textFields = {
  title: z.string().trim().max(80).optional(),
  subtitle: z.string().trim().max(140).optional(),
  link: linkSchema.optional(),
};

/** Sent as multipart form fields alongside the `image` file (and optional `mobileImage`). */
export const createBannerSchema = z.object({ ...textFields, showOnDesktop: z.stringbool().optional() });
export type CreateBannerInput = z.infer<typeof createBannerSchema>;

export const updateBannerSchema = z
  .object({ ...textFields, isActive: z.boolean().optional(), showOnDesktop: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateBannerInput = z.infer<typeof updateBannerSchema>;

export const listBannersQuerySchema = paginationQuerySchema.extend({ isActive: isActiveQuerySchema });
export type ListBannersQuery = z.infer<typeof listBannersQuerySchema>;

/** Every banner id, in the new display order. */
export const reorderBannersSchema = z.object({
  ids: z
    .array(objectIdSchema)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'Each banner may appear only once'),
});
export type ReorderBannersInput = z.infer<typeof reorderBannersSchema>;
