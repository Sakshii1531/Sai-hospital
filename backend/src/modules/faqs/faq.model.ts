import { Schema, model, type Types } from 'mongoose';

/** A question and answer shown in the website's FAQ section, in `order`. */
export interface Faq {
  _id: Types.ObjectId;
  question: string;
  answer: string;
  /** Position on the website: lowest first. */
  order: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const faqSchema = new Schema<Faq>(
  {
    question: { type: String, required: true, trim: true, maxlength: 200 },
    answer: { type: String, required: true, trim: true, maxlength: 2000 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
faqSchema.index({ isActive: 1, order: 1 });

export const FaqModel = model<Faq>('Faq', faqSchema);
