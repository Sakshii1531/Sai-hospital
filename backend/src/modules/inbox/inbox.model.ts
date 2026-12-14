import { Schema, model, type Types } from 'mongoose';

/** in_app is the record itself; the others are sent through outside services when available. */
export const CHANNELS = ['in_app', 'push', 'email', 'sms', 'whatsapp'] as const;
export type Channel = (typeof CHANNELS)[number];
export type ExternalChannel = Exclude<Channel, 'in_app'>;
/** Those a message asks for. `push` goes to everyone who switched it on, without asking. */
export type RequestedChannel = Exclude<ExternalChannel, 'push'>;

/** sent, failed (can be retried) or skipped (channel off, no address, or no provider). */
export const DELIVERY_STATUSES = ['pending', 'sent', 'failed', 'skipped'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export interface Delivery {
  channel: Channel;
  status: DeliveryStatus;
  error?: string;
  attempts: number;
  at: Date;
}

/** One message to one user: shown in the app, and copied to their phone and email (SMS and WhatsApp once there is a provider). */
export interface InboxMessage {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  /** Machine name of what happened, e.g. "home_collection.technician_assigned". */
  event: string;
  title: string;
  body: string;
  /** Shown on the phone instead of `body`, when that has details a lock screen shouldn't. */
  pushBody?: string;
  /** Where in the app the message leads, e.g. "/my-home-collections/<id>". */
  link?: string;
  /** The record it is about (a booking...), for lookups. */
  refId?: Types.ObjectId;
  readAt?: Date;
  deliveries: Delivery[];
  createdAt: Date;
  updatedAt: Date;
}

const deliverySchema = new Schema<Delivery>(
  {
    channel: { type: String, enum: CHANNELS, required: true },
    status: { type: String, enum: DELIVERY_STATUSES, required: true },
    error: { type: String },
    attempts: { type: Number, default: 0 },
    at: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const inboxSchema = new Schema<InboxMessage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    event: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    pushBody: { type: String, trim: true },
    link: { type: String },
    refId: { type: Schema.Types.ObjectId, index: true },
    readAt: { type: Date },
    deliveries: { type: [deliverySchema], default: [] },
  },
  { timestamps: true },
);

inboxSchema.index({ userId: 1, createdAt: -1 });
inboxSchema.index({ 'deliveries.status': 1, createdAt: -1 });

export const InboxModel = model<InboxMessage>('InboxMessage', inboxSchema);
