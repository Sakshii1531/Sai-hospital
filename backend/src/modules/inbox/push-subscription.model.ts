import { Schema, model, type Types } from 'mongoose';

/**
 * A browser that shows notifications for an account. One browser can be signed in to the website
 * and to the admin panel at once, so it may be here once for each; a new person signing in to
 * either takes over that entry.
 */
export interface PushSubscription {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  panel: 'patient' | 'admin';
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: Date;
  updatedAt: Date;
}

const pushSubscriptionSchema = new Schema<PushSubscription>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    panel: { type: String, enum: ['patient', 'admin'], required: true },
    endpoint: { type: String, required: true },
    keys: {
      type: new Schema(
        { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
        { _id: false },
      ),
      required: true,
    },
  },
  { timestamps: true },
);
pushSubscriptionSchema.index({ endpoint: 1, panel: 1 }, { unique: true });

export const PushSubscriptionModel = model<PushSubscription>('PushSubscription', pushSubscriptionSchema);
