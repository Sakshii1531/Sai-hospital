import { z } from 'zod';

import { emailSchema, phoneSchema, timeSchema } from '../../core/http/schemas.js';
import { FOLLOW_UP_CHARGES } from './settings.model.js';

/** Everything here is public: the website shows it to visitors. */
export const SiteSettingsSchema = z.object({
  /** The saved name, or the default one. */
  hospitalName: z.string(),
  /** The hospital's logo: absolute (Cloudinary) or relative to the API base (local). */
  logoUrl: z.string().optional(),
  /** The brand colour ("#0f6a77"); missing: the built-in colours. */
  themeColor: z.string().optional(),
  /** Home banner heading and text; the website uses its own wording when they are missing. */
  heroTitle: z.string().optional(),
  heroText: z.string().optional(),
  supportPhone: z.string().optional(),
  emergencyPhone: z.string().optional(),
  supportEmail: z.string().optional(),
  supportHours: z.string().optional(),
  chatEnabled: z.boolean(),
  /** Days after the appointment date a booking can still be checked in (0: on the day only). */
  appointmentValidityDays: z.number().int(),
  /** Minutes after the appointment time a patient can still check in, before it counts as missed. */
  missedGraceMinutes: z.number().int(),
  /** What a follow-up the doctor advised costs: the full fee, a percentage off, or nothing. */
  followUpCharge: z.enum(FOLLOW_UP_CHARGES),
  followUpDiscountPercent: z.number().int(),
  /** Days after the visit the follow-up must take place in to get that price. */
  followUpValidityDays: z.number().int(),
  /** Hospital lab visits: days after the chosen date the patient can still come (0: that day only). */
  labValidityDays: z.number().int(),
  /** Lab hours, and the end of the morning window for fasting tests ("HH:mm"). */
  labOpensAt: z.string(),
  labClosesAt: z.string(),
  fastingWindowEndsAt: z.string(),
  /** Share (%) of what was paid refunded when a paid lab booking expires unused (0: nothing). */
  labExpiryRefundPercent: z.number().int(),
  instagramUrl: z.string().optional(),
  xUrl: z.string().optional(),
  facebookUrl: z.string().optional(),
  linkedinUrl: z.string().optional(),
  /** Home banner picture: absolute (Cloudinary) or relative to the API base (local). */
  heroImageUrl: z.string().optional(),
  /** Picture beside the FAQ section, same URL rules as heroImageUrl. */
  faqImageUrl: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type SiteSettingsDto = z.infer<typeof SiteSettingsSchema>;

/** Longest an admin can keep a missed booking open for a late check-in. */
export const MAX_APPOINTMENT_VALIDITY_DAYS = 30;

/** Shortest and longest wait for a late patient before their visit counts as missed. */
export const MIN_MISSED_GRACE_MINUTES = 5;
export const MAX_MISSED_GRACE_MINUTES = 120;

/** Longest a follow-up price can be offered after the visit. */
export const MAX_FOLLOW_UP_VALIDITY_DAYS = 90;

/** Longest a hospital lab booking stays valid after its date. */
export const MAX_LAB_VALIDITY_DAYS = 30;

/** A value sets the field, "" clears it, leaving it out keeps it. */
const clearable = <T extends z.ZodType>(schema: T) => schema.or(z.literal('')).optional();

/** Emergency lines can be short codes (108, 112) as well as full numbers. */
const emergencyNumberSchema = z
  .string()
  .trim()
  .max(20)
  .regex(/^\+?(?:[\s-]*\d){3,15}[\s-]*$/, 'Enter a phone number or short code such as 108');

/** sRGB relative luminance of "#rrggbb" (WCAG). */
export function luminance(hex: string) {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Least contrast of white text on the brand colour (buttons): the WCAG AA level for normal text. */
export const MIN_THEME_CONTRAST = 4.5;

/** A brand colour white text stays readable on. */
const themeColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, 'Enter a colour like #0f6a77')
  .refine(
    (hex) => 1.05 / (luminance(hex) + 0.05) >= MIN_THEME_CONTRAST,
    'Too light: white text on buttons would be hard to read. Pick a darker colour.',
  );

/** A full https:// link to a social profile. */
const profileUrl = z
  .string()
  .trim()
  .max(300)
  .pipe(z.url({ protocol: /^https$/, error: 'Enter the full link, starting with https://' }));

export const updateSettingsSchema = z
  .object({
    hospitalName: clearable(z.string().trim().min(2).max(80)),
    themeColor: clearable(themeColorSchema),
    heroTitle: clearable(z.string().trim().min(3).max(80)),
    heroText: clearable(z.string().trim().min(3).max(240)),
    supportPhone: clearable(phoneSchema),
    emergencyPhone: clearable(emergencyNumberSchema),
    supportEmail: clearable(emailSchema),
    supportHours: clearable(z.string().trim().max(120)),
    chatEnabled: z.boolean().optional(),
    appointmentValidityDays: z.number().int().min(0).max(MAX_APPOINTMENT_VALIDITY_DAYS).optional(),
    missedGraceMinutes: z
      .number()
      .int()
      .min(MIN_MISSED_GRACE_MINUTES)
      .max(MAX_MISSED_GRACE_MINUTES)
      .optional(),
    followUpCharge: z.enum(FOLLOW_UP_CHARGES).optional(),
    followUpDiscountPercent: z.number().int().min(1).max(99).optional(),
    followUpValidityDays: z.number().int().min(1).max(MAX_FOLLOW_UP_VALIDITY_DAYS).optional(),
    labValidityDays: z.number().int().min(0).max(MAX_LAB_VALIDITY_DAYS).optional(),
    labOpensAt: timeSchema.optional(),
    labClosesAt: timeSchema.optional(),
    fastingWindowEndsAt: timeSchema.optional(),
    labExpiryRefundPercent: z.number().int().min(0).max(100).optional(),
    instagramUrl: clearable(profileUrl),
    xUrl: clearable(profileUrl),
    facebookUrl: clearable(profileUrl),
    linkedinUrl: clearable(profileUrl),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
