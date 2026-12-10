import { Schema, model, type Types } from 'mongoose';

import type { PublicImage } from '../../infra/storage.js';

/** A titled card: a value, objective or facility. */
export interface AboutCard {
  title: string;
  text?: string;
}

/** A headline figure, e.g. { value: "25+", label: "Years of care" }. */
export interface AboutStat {
  value: string;
  label: string;
}

export interface AboutAchievement {
  /** Free text so "2019" and "2019–2021" both work. */
  year?: string;
  title: string;
  text?: string;
}

export interface AboutGalleryImage {
  _id: Types.ObjectId;
  image: PublicImage;
  caption?: string;
}

/** The website's About us page, edited in the admin console. A single document (key "about"). */
export interface AboutPage {
  _id: Types.ObjectId;
  key: 'about';
  /** Banner heading and the line under it. */
  heading?: string;
  intro?: string;
  /** History of the hospital; blank lines separate paragraphs. */
  story?: string;
  vision?: string;
  mission?: string;
  /** Values and healthcare objectives. */
  values: AboutCard[];
  stats: AboutStat[];
  /** Infrastructure and medical facilities. */
  facilities: AboutCard[];
  achievements: AboutAchievement[];
  /** Commitment to patient care. */
  commitment?: string;
  /** Whether the page lists the active departments. */
  showDepartments: boolean;
  /** Picture beside the story. */
  storyImage?: PublicImage;
  /** Photos of the hospital, in display order. */
  gallery: AboutGalleryImage[];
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

const cardSchema = new Schema<AboutCard>(
  { title: { type: String, required: true, trim: true }, text: { type: String, trim: true } },
  { _id: false },
);

const statSchema = new Schema<AboutStat>(
  {
    value: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const achievementSchema = new Schema<AboutAchievement>(
  {
    year: { type: String, trim: true },
    title: { type: String, required: true, trim: true },
    text: { type: String, trim: true },
  },
  { _id: false },
);

const galleryImageSchema = new Schema<AboutGalleryImage>({
  image: { type: publicImageSchema, required: true },
  caption: { type: String, trim: true },
});

const aboutSchema = new Schema<AboutPage>(
  {
    key: { type: String, enum: ['about'], required: true, unique: true },
    heading: { type: String, trim: true },
    intro: { type: String, trim: true },
    story: { type: String, trim: true },
    vision: { type: String, trim: true },
    mission: { type: String, trim: true },
    values: { type: [cardSchema], default: [] },
    stats: { type: [statSchema], default: [] },
    facilities: { type: [cardSchema], default: [] },
    achievements: { type: [achievementSchema], default: [] },
    commitment: { type: String, trim: true },
    showDepartments: { type: Boolean, default: true },
    storyImage: { type: publicImageSchema, default: undefined },
    gallery: { type: [galleryImageSchema], default: [] },
  },
  { timestamps: true },
);

export const AboutModel = model<AboutPage>('AboutPage', aboutSchema);
