import { Schema, model, type Types } from 'mongoose';

import type { PublicImage } from '../../infra/storage.js';

/** What a follow-up costs: the doctor's full fee, part of it, or nothing. */
export const FOLLOW_UP_CHARGES = ['full', 'discounted', 'free'] as const;
export type FollowUpCharge = (typeof FOLLOW_UP_CHARGES)[number];

/** Hospital-wide settings edited in the admin console. A single document (key "site"). */
export interface SiteSettings {
  _id: Types.ObjectId;
  key: 'site';
  /** Name shown across the website, app and emails. */
  hospitalName?: string;
  /** The hospital's logo, shown beside the name in the website, app and admin panel. */
  logo?: PublicImage;
  /**
   * The brand colour ("#0f6a77") of the website, app and admin panel: buttons, links, highlights.
   * Missing: the built-in colours.
   */
  themeColor?: string;
  /** Home banner heading and the line under it. */
  heroTitle?: string;
  heroText?: string;
  supportPhone?: string;
  emergencyPhone?: string;
  supportEmail?: string;
  /** Free text shown to visitors, e.g. "Mon–Sat, 9 AM – 8 PM". */
  supportHours?: string;
  chatEnabled: boolean;
  /**
   * Days after the appointment date a booking can still be checked in (0: on the day only).
   * A late check-in moves the visit into that day's live queue.
   */
  appointmentValidityDays?: number;
  /**
   * Minutes after the appointment time a patient can still check in. After that the visit is
   * marked missed and its slot let go; later patients keep their times.
   */
  missedGraceMinutes?: number;
  /** What a follow-up visit the doctor advised costs, and for how many days after the visit. */
  followUpCharge?: FollowUpCharge;
  followUpDiscountPercent?: number;
  followUpValidityDays?: number;
  /**
   * Lab tests booked for a hospital visit: days after the chosen date the patient can still come
   * in (0: on the day only). After that the order expires.
   */
  labValidityDays?: number;
  /** Lab hours ("HH:mm", hospital time), and the end of the morning window for fasting tests. */
  labOpensAt?: string;
  labClosesAt?: string;
  fastingWindowEndsAt?: string;
  /** Share (%) of what was paid that goes back when a paid lab booking expires unused (0: kept). */
  labExpiryRefundPercent?: number;
  /** Social profiles linked from the website footer. */
  instagramUrl?: string;
  xUrl?: string;
  facebookUrl?: string;
  linkedinUrl?: string;
  /** Doctor/staff picture on the website's home banner (see infra/storage.ts). */
  heroImage?: PublicImage;
  /** Picture beside the website's FAQ section. */
  faqImage?: PublicImage;
  createdAt: Date;
  updatedAt: Date;
}

const publicImageSchema = new Schema<PublicImage>(
  {
    key: { type: String, required: true },
    provider: { type: String, enum: ['cloudinary', 'local'], required: true },
    url: { type: String, required: true },
  },
  { _id: false },
);

const settingsSchema = new Schema<SiteSettings>(
  {
    key: { type: String, enum: ['site'], required: true, unique: true },
    hospitalName: { type: String, trim: true, maxlength: 80 },
    logo: { type: publicImageSchema, default: undefined },
    themeColor: { type: String, trim: true, lowercase: true },
    heroTitle: { type: String, trim: true, maxlength: 80 },
    heroText: { type: String, trim: true, maxlength: 240 },
    supportPhone: { type: String, trim: true },
    emergencyPhone: { type: String, trim: true },
    supportEmail: { type: String, trim: true, lowercase: true },
    supportHours: { type: String, trim: true, maxlength: 120 },
    chatEnabled: { type: Boolean, default: true },
    appointmentValidityDays: { type: Number, min: 0, max: 30 },
    missedGraceMinutes: { type: Number, min: 5, max: 120 },
    followUpCharge: { type: String, enum: FOLLOW_UP_CHARGES },
    followUpDiscountPercent: { type: Number, min: 1, max: 99 },
    followUpValidityDays: { type: Number, min: 1, max: 90 },
    labValidityDays: { type: Number, min: 0, max: 30 },
    labOpensAt: { type: String },
    labClosesAt: { type: String },
    fastingWindowEndsAt: { type: String },
    labExpiryRefundPercent: { type: Number, min: 0, max: 100 },
    instagramUrl: { type: String, trim: true },
    xUrl: { type: String, trim: true },
    facebookUrl: { type: String, trim: true },
    linkedinUrl: { type: String, trim: true },
    heroImage: { type: publicImageSchema, default: undefined },
    faqImage: { type: publicImageSchema, default: undefined },
  },
  { timestamps: true },
);

export const SettingsModel = model<SiteSettings>('Settings', settingsSchema);
