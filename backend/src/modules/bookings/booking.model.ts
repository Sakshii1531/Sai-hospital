import { Schema, model, type Types } from 'mongoose';

import { forPersonSchema, type ForPerson } from '../family/index.js';

/**
 * A doctor visit and lab tests booked together, at one branch, for one person. Each part stays its
 * own record and goes its own way (queue, sample, cancelling, payment); this only says that they
 * belong together. Nothing about their progress is stored here, so it can never disagree with them.
 */
export interface CombinedBooking {
  _id: Types.ObjectId;
  /** "BK-7KQ2XA9C": what the patient shows or reads out at the reception. */
  bookingNo: string;
  patientId: Types.ObjectId;
  forPerson?: ForPerson;
  branchId: Types.ObjectId;
  appointmentId: Types.ObjectId;
  labOrderId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const combinedBookingSchema = new Schema<CombinedBooking>(
  {
    bookingNo: { type: String, required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    // Each visit and each order belongs to one booking at most, even when two are made at once.
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    labOrderId: { type: Schema.Types.ObjectId, ref: 'LabOrder', required: true, unique: true },
  },
  { timestamps: true },
);
combinedBookingSchema.index({ patientId: 1, createdAt: -1 });

export const CombinedBookingModel = model<CombinedBooking>('CombinedBooking', combinedBookingSchema);
