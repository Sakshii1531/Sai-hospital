import { Schema, model, type Types } from 'mongoose';

/** Someone who signed up on the website for news and offers. */
export interface Subscriber {
  _id: Types.ObjectId;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

const subscriberSchema = new Schema<Subscriber>(
  { email: { type: String, required: true, trim: true, lowercase: true, unique: true } },
  { timestamps: true },
);

export const SubscriberModel = model<Subscriber>('NewsletterSubscriber', subscriberSchema);
