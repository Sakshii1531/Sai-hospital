import { Schema, model, type Types } from 'mongoose';

import type { PublicImage } from '../../infra/storage.js';

/** One headed part of an article ("Causes", "Treatment"…). The body is plain text. */
export interface BlogSection {
  heading: string;
  /** Paragraphs are separated by a blank line; lines starting with "- " are a bullet list. */
  body: string;
}

/**
 * A health article for the website's "Blogs & health insights": shown on the home page (latest
 * five), on /blogs and at /blogs/:slug, once published.
 */
export interface Blog {
  _id: Types.ObjectId;
  title: string;
  /** The article's address: /blogs/<slug>. Set from the title and kept when the title changes. */
  slug: string;
  /** A short label such as "Women's health" or "Vaccines". */
  category: string;
  /** One or two sentences shown on cards. */
  excerpt: string;
  /** Who wrote or reviewed it, e.g. "Dr Maria Robinson, MD". */
  authorName: string;
  coverImage?: PublicImage;
  sections: BlogSection[];
  isPublished: boolean;
  /** The date shown on the article; set when it is first published unless the admin picks one. */
  publishedAt?: Date;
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

const sectionSchema = new Schema<BlogSection>(
  {
    heading: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 20_000 },
  },
  { _id: false },
);

const blogSchema = new Schema<Blog>(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 120 },
    category: { type: String, required: true, trim: true, maxlength: 40 },
    excerpt: { type: String, required: true, trim: true, maxlength: 300 },
    authorName: { type: String, required: true, trim: true, maxlength: 100 },
    coverImage: { type: imageSchema },
    sections: { type: [sectionSchema], default: [] },
    isPublished: { type: Boolean, default: false },
    publishedAt: { type: Date },
  },
  { timestamps: true },
);
blogSchema.index({ isPublished: 1, publishedAt: -1 });

export const BlogModel = model<Blog>('Blog', blogSchema);
