import { Schema, model, type Types } from 'mongoose';

/** A patient's review shown on the website's home page, in `order`. Added by admins with consent. */
export interface Review {
  _id: Types.ObjectId;
  /** The name the patient agreed to show, e.g. "Anita S.". */
  name: string;
  /** What the review is about, e.g. "Cardiology" or "Lab tests". */
  topic?: string;
  /** Whole stars, 1 to 5. */
  rating: number;
  text: string;
  /** Position on the website: lowest first. */
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const reviewSchema = new Schema<Review>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    topic: { type: String, trim: true, maxlength: 60 },
    rating: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, required: true, trim: true, maxlength: 600 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
reviewSchema.index({ isActive: 1, order: 1 });

export const ReviewModel = model<Review>('Review', reviewSchema);
