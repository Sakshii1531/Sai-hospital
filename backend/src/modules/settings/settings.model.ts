import { Schema, model, type Types } from 'mongoose';

import type { PublicImage } from '../../infra/storage.js';

/** Hospital-wide settings edited in the admin console. A single document (key "site"). */
export interface SiteSettings {
  _id: Types.ObjectId;
  key: 'site';
  /** Name shown across the website, app and emails. */
  hospitalName?: string;
  /** Home banner heading and the line under it. */
  heroTitle?: string;
  heroText?: string;
  supportPhone?: string;
  emergencyPhone?: string;
  supportEmail?: string;
  /** Free text shown to visitors, e.g. "Mon–Sat, 9 AM – 8 PM". */
  supportHours?: string;
  chatEnabled: boolean;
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
    heroTitle: { type: String, trim: true, maxlength: 80 },
    heroText: { type: String, trim: true, maxlength: 240 },
    supportPhone: { type: String, trim: true },
    emergencyPhone: { type: String, trim: true },
    supportEmail: { type: String, trim: true, lowercase: true },
    supportHours: { type: String, trim: true, maxlength: 120 },
    chatEnabled: { type: Boolean, default: true },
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
