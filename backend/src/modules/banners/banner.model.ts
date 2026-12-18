import { Schema, model, type Types } from 'mongoose';

import type { PublicImage } from '../../infra/storage.js';

/**
 * A promotional slide in the mobile app's home-screen carousel (below the search bar): a wide
 * 2:1 picture, an optional 3:2 one for phones, and an optional caption and link, shown in `order`
 * while active.
 */
export interface Banner {
  _id: Types.ObjectId;
  image: PublicImage;
  /** Shown on phones instead of `image`, which is cropped there when this is missing. */
  mobileImage?: PublicImage;
  title?: string;
  subtitle?: string;
  /** Where a tap goes: a page of this site ("/doctors") or a full web address. */
  link?: string;
  /** Position in the carousel: lowest first. */
  order: number;
  isActive: boolean;
  /** Also shown on the desktop website's home page while active. Missing on older banners: yes. */
  showOnDesktop?: boolean;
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

const bannerSchema = new Schema<Banner>(
  {
    image: { type: imageSchema, required: true },
    mobileImage: { type: imageSchema },
    title: { type: String, trim: true, maxlength: 80 },
    subtitle: { type: String, trim: true, maxlength: 140 },
    link: { type: String, trim: true, maxlength: 300 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    showOnDesktop: { type: Boolean, default: true },
  },
  { timestamps: true },
);
bannerSchema.index({ isActive: 1, order: 1 });

export const BannerModel = model<Banner>('Banner', bannerSchema);
