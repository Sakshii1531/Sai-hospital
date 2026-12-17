import { Schema, model, type Types } from 'mongoose';

import type { PublicImage } from '../../infra/storage.js';

/**
 * announcement: a notice or alert, shown in the slim strip under the header on the home page.
 * offer: a promotion or health camp, shown as a card in the home page's "Offers & camps" section.
 */
export const ANNOUNCEMENT_KINDS = ['announcement', 'offer'] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

/**
 * Something the hospital tells visitors on the home page: shown in `order` while active, within
 * its dates (hospital-local, inclusive; either may be open), to every branch or to one.
 */
export interface Announcement {
  _id: Types.ObjectId;
  kind: AnnouncementKind;
  title: string;
  description?: string;
  image?: PublicImage;
  /** A short tag on the item, e.g. "New", "Urgent", "Limited offer". */
  badge?: string;
  /** Where its button goes: a page of this site ("/tests?search=…") or a full web address. */
  ctaLink?: string;
  ctaLabel?: string;
  /** Shown only to visitors of this branch; missing: every branch. */
  branchId?: Types.ObjectId;
  /** First and last day it is shown ("2026-12-20"); missing: no limit that side. */
  startDate?: string;
  endDate?: string;
  /** Position within its kind: lowest first. */
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const imageSchema = new Schema<PublicImage>(
  {
    key: { type: String, required: true },
    provider: { type: String, enum: ['cloudinary', 'local'], required: true },
    url: { type: String, required: true },
  },
  { _id: false },
);

const announcementSchema = new Schema<Announcement>(
  {
    kind: { type: String, enum: ANNOUNCEMENT_KINDS, required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 300 },
    image: { type: imageSchema },
    badge: { type: String, trim: true, maxlength: 24 },
    ctaLink: { type: String, trim: true, maxlength: 300 },
    ctaLabel: { type: String, trim: true, maxlength: 30 },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    startDate: { type: String },
    endDate: { type: String },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
announcementSchema.index({ kind: 1, isActive: 1, order: 1 });

export const AnnouncementModel = model<Announcement>('Announcement', announcementSchema);
