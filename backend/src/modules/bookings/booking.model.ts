import { Schema, model, type Types } from 'mongoose';

import { forPersonSchema, type ForPerson } from '../family/index.js';

/**
 * A doctor and lab tests booked together, for one person: the doctor at the hospital, by video or
 * at home, and the tests at the hospital lab or collected at home. Each part stays its own record
 * and goes its own way (queue, sample, cancelling, payment); this only says that they belong
 * together. Nothing about their progress is stored here, so it can never disagree with them.
 *
 * Only a visit at the hospital with tests at its lab is one arrival at the reception; the other
 * pairs are kept together for the patient and paid in one go.
 */
export interface CombinedBooking {
  _id: Types.ObjectId;
  /** "BK-7KQ2XA9C": what the patient shows or reads out at the reception. */
  bookingNo: string;
  patientId: Types.ObjectId;
  forPerson?: ForPerson;
  /** Where the patient comes, or the branch that serves their home. */
  branchId: Types.ObjectId;
  /** The doctor: a visit at the hospital, a video consultation, or the appointment of a home visit. */
  appointmentId: Types.ObjectId;
  /** The tests: at the hospital lab, or collected at home. One of the two. */
  labOrderId?: Types.ObjectId;
  homeCollectionId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const combinedBookingSchema = new Schema<CombinedBooking>(
  {
    bookingNo: { type: String, required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    // Each visit, order and collection belongs to one booking at most, even when two are made at once.
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    labOrderId: { type: Schema.Types.ObjectId, ref: 'LabOrder' },
    homeCollectionId: { type: Schema.Types.ObjectId, ref: 'HomeCollectionBooking' },
  },
  { timestamps: true },
);
combinedBookingSchema.index({ patientId: 1, createdAt: -1 });
// Unique where set: a booking has one kind of tests, so the other is missing.
for (const field of ['labOrderId', 'homeCollectionId'])
  combinedBookingSchema.index(
    { [field]: 1 },
    { unique: true, name: `${field}_unique`, partialFilterExpression: { [field]: { $exists: true } } },
  );

export const CombinedBookingModel = model<CombinedBooking>('CombinedBooking', combinedBookingSchema);

/**
 * Bookings made before home collections could join had every lab order unique, which a booking
 * without one would break: brings the indexes in line with the schema.
 */
export const ensureBookingIndexes = () => CombinedBookingModel.syncIndexes();
