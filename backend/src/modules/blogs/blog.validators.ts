import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, isActiveQuerySchema, searchQuerySchema } from '../../core/http/schemas.js';

export const BlogSectionSchema = z.object({
  heading: z.string().trim().min(1, 'Give this section a heading').max(120),
  body: z.string().trim().min(1, 'Write this section').max(20_000),
});

/** A blog on a card: everything but the article's sections. */
export const BlogSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  category: z.string(),
  excerpt: z.string(),
  authorName: z.string(),
  /** Absolute (Cloudinary) or relative to the API base ("/media/blogs/…"). */
  coverImageUrl: z.string().optional(),
  isPublished: z.boolean(),
  publishedAt: z.string().optional(),
  /** Estimated reading time, from the word count. */
  readMinutes: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BlogSummaryDto = z.infer<typeof BlogSummarySchema>;

export const BlogSchema = BlogSummarySchema.extend({ sections: z.array(BlogSectionSchema) });
export type BlogDto = z.infer<typeof BlogSchema>;

/** Lowercase words joined by hyphens: the article's address. */
const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens, like travel-vaccines');

const fields = {
  title: z.string().trim().min(3, 'Enter a title').max(160),
  category: z.string().trim().min(2, 'Enter a category').max(40),
  excerpt: z.string().trim().min(10, 'Write a short summary').max(300),
  authorName: z.string().trim().min(2, 'Enter the author').max(100),
  sections: z.array(BlogSectionSchema).min(1, 'Add at least one section').max(30),
  isPublished: z.boolean(),
  /** The date shown on the article. Defaults to the day it is first published. */
  publishedAt: dateOnlySchema,
  slug: slugSchema,
};

export const createBlogSchema = z.object({
  ...fields,
  isPublished: fields.isPublished.default(false),
  publishedAt: fields.publishedAt.optional(),
  slug: fields.slug.optional(),
});
export type CreateBlogInput = z.infer<typeof createBlogSchema>;

export const updateBlogSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateBlogInput = z.infer<typeof updateBlogSchema>;

export const listBlogsQuerySchema = paginationQuerySchema.extend({
  search: searchQuerySchema,
  category: z.string().trim().min(1).max(40).optional(),
  /** Only admins may ask for drafts; everyone else always gets published blogs. */
  isPublished: isActiveQuerySchema,
});
export type ListBlogsQuery = z.infer<typeof listBlogsQuerySchema>;

/** A blog's id (admin) or its slug (the public article page). */
export const blogRefParamsSchema = z.object({ ref: z.string().trim().min(1).max(120) });
export type BlogRefParams = z.infer<typeof blogRefParamsSchema>;
