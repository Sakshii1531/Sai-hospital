import { z } from 'zod';

import { objectIdSchema } from '../../core/http/schemas.js';

/** Most gallery photos the page holds. */
export const ABOUT_GALLERY_MAX = 12;

const CardSchema = z.object({ title: z.string(), text: z.string().optional() });
const StatSchema = z.object({ value: z.string(), label: z.string() });
const AchievementSchema = z.object({
  year: z.string().optional(),
  title: z.string(),
  text: z.string().optional(),
});
const GalleryImageSchema = z.object({
  id: z.string(),
  /** Absolute (Cloudinary) or relative to the API base (local). */
  url: z.string(),
  caption: z.string().optional(),
});

/** Everything here is public: the website's About us page. Missing text means "not written yet". */
export const AboutPageSchema = z.object({
  heading: z.string().optional(),
  intro: z.string().optional(),
  story: z.string().optional(),
  vision: z.string().optional(),
  mission: z.string().optional(),
  values: z.array(CardSchema),
  stats: z.array(StatSchema),
  facilities: z.array(CardSchema),
  achievements: z.array(AchievementSchema),
  commitment: z.string().optional(),
  showDepartments: z.boolean(),
  storyImageUrl: z.string().optional(),
  gallery: z.array(GalleryImageSchema),
  updatedAt: z.string().optional(),
});
export type AboutPageDto = z.infer<typeof AboutPageSchema>;

/** A value sets the field, "" clears it, leaving it out keeps it. */
const clearable = (max: number, min = 2) => z.string().trim().min(min).max(max).or(z.literal('')).optional();
/** Optional text inside a list item: "" is dropped. */
const optionalItemText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

const cardInput = z.object({ title: z.string().trim().min(2).max(80), text: optionalItemText(400) });

/** Lists are replaced whole: send the full list, in display order ([] empties it). */
export const updateAboutSchema = z
  .object({
    heading: clearable(100),
    intro: clearable(400),
    story: clearable(4000),
    vision: clearable(800),
    mission: clearable(800),
    values: z.array(cardInput).max(8).optional(),
    stats: z
      .array(z.object({ value: z.string().trim().min(1).max(20), label: z.string().trim().min(2).max(60) }))
      .max(6)
      .optional(),
    facilities: z.array(cardInput).max(16).optional(),
    achievements: z
      .array(
        z.object({
          year: optionalItemText(20),
          title: z.string().trim().min(2).max(120),
          text: optionalItemText(400),
        }),
      )
      .max(24)
      .optional(),
    commitment: clearable(2000),
    showDepartments: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateAboutInput = z.infer<typeof updateAboutSchema>;

/** Multipart text field sent with a gallery photo. */
export const addGalleryImageSchema = z.object({ caption: optionalItemText(120) });
export type AddGalleryImageInput = z.infer<typeof addGalleryImageSchema>;

export const updateGalleryImageSchema = z.object({ caption: z.string().trim().max(120) });
export type UpdateGalleryImageInput = z.infer<typeof updateGalleryImageSchema>;

/** Every gallery photo id, in the new display order. */
export const reorderGallerySchema = z.object({
  ids: z
    .array(objectIdSchema)
    .max(ABOUT_GALLERY_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Each photo may appear only once'),
});
export type ReorderGalleryInput = z.infer<typeof reorderGallerySchema>;
