import { Schema, model, type Types } from 'mongoose';

import { ROLES, type Role } from '../../core/auth/roles.js';

export interface ActivityActor {
  id: Types.ObjectId;
  name: string;
  role: Role;
}

/**
 * Append-only history of a booking: who created, assigned, collected, processed and approved it,
 * and when. Entries marked visibleToPatient make up the patient's status timeline.
 */
export interface Activity {
  _id: Types.ObjectId;
  bookingId: Types.ObjectId;
  sampleId?: Types.ObjectId;
  action: string;
  fromStatus?: string;
  toStatus?: string;
  /** Missing for automatic changes (payment webhooks, expiry). */
  actor?: ActivityActor;
  note?: string;
  visibleToPatient: boolean;
  /** Sent with each visit update so a retried request (double click, bad network) is applied once. */
  clientEventId?: string;
  /** When it happened, if recorded later than it happened. */
  occurredAt: Date;
  createdAt: Date;
}

const activitySchema = new Schema<Activity>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'HomeCollectionBooking', required: true },
    sampleId: { type: Schema.Types.ObjectId },
    action: { type: String, required: true },
    fromStatus: { type: String },
    toStatus: { type: String },
    actor: {
      type: new Schema<ActivityActor>(
        { id: Schema.Types.ObjectId, name: String, role: { type: String, enum: ROLES } },
        { _id: false },
      ),
    },
    note: { type: String },
    visibleToPatient: { type: Boolean, default: false },
    clientEventId: { type: String },
    occurredAt: { type: Date, default: () => new Date() },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activitySchema.index({ bookingId: 1, occurredAt: 1 });
activitySchema.index(
  { bookingId: 1, clientEventId: 1 },
  { unique: true, partialFilterExpression: { clientEventId: { $type: 'string' } } },
);

export const ActivityModel = model<Activity>('HomeCollectionActivity', activitySchema);
