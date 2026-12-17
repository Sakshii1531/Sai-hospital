import { Schema, model, type Types } from 'mongoose';

/** admin: typed in by staff (with the patient's consent). patient: written by the patient about a booking. */
export const REVIEW_SOURCES = ['admin', 'patient'] as const;
export type ReviewSource = (typeof REVIEW_SOURCES)[number];

/** The bookings a patient can review once they are done. */
export const REVIEW_KINDS = ['appointment', 'lab_order', 'home_collection'] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

/** What was reviewed: worked out from the booking, never chosen by the patient. */
export const REVIEW_SERVICES = [
  'hospital_visit',
  'video_consultation',
  'home_visit',
  'lab_test',
  'home_collection',
] as const;
export type ReviewService = (typeof REVIEW_SERVICES)[number];

/** A patient's review written about one of their completed bookings. */
export interface ReviewedBooking {
  kind: ReviewKind;
  id: Types.ObjectId;
  /** The booking number the patient and staff know it by (APT-…, LAB-…, HC-…). */
  ref: string;
  /** When it was completed: reviews can be written and changed for a while after. */
  completedAt: Date;
}

/**
 * A patient review. Shown on the website's home page (in `order`) while `isActive`. Patients'
 * own reviews start hidden and `pending` until staff publish (or hide) them, and go back to
 * pending whenever the patient changes them.
 */
export interface Review {
  _id: Types.ObjectId;
  source?: ReviewSource;
  /** The name shown, e.g. "Anita S." (patients: their first name and initial). */
  name: string;
  /** The tag shown with it, e.g. "Cardiology" or "Lab tests". */
  topic?: string;
  /** Whole stars, 1 to 5. */
  rating: number;
  /** Optional for patients' reviews (stars only); a review without it is never shown on the website. */
  text?: string;
  /** Position on the website: lowest first. */
  order: number;
  isActive: boolean;
  /** Patients' reviews: new or changed, and not yet published or hidden by staff. */
  pending?: boolean;
  /** Patients' reviews: the patient agreed to show it on the website. Without it, staff only. */
  showOnWebsite?: boolean;
  patientId?: Types.ObjectId;
  booking?: ReviewedBooking;
  service?: ReviewService;
  doctorId?: Types.ObjectId;
  doctorName?: string;
  branchId?: Types.ObjectId;
  branchName?: string;
  departmentName?: string;
  /** Lab bookings: the tests (and packages) reviewed. */
  tests?: string[];
  /** Last time staff published or hid it. */
  moderatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<ReviewedBooking>(
  {
    kind: { type: String, enum: REVIEW_KINDS, required: true },
    id: { type: Schema.Types.ObjectId, required: true },
    ref: { type: String, required: true },
    completedAt: { type: Date, required: true },
  },
  { _id: false },
);

const reviewSchema = new Schema<Review>(
  {
    source: { type: String, enum: REVIEW_SOURCES, default: 'admin' },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    topic: { type: String, trim: true, maxlength: 60 },
    rating: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, trim: true, maxlength: 600 },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    pending: { type: Boolean },
    showOnWebsite: { type: Boolean },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    booking: { type: bookingSchema },
    service: { type: String, enum: REVIEW_SERVICES },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', index: true },
    doctorName: { type: String },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    branchName: { type: String },
    departmentName: { type: String },
    tests: { type: [String], default: undefined },
    moderatedAt: { type: Date },
  },
  { timestamps: true },
);
reviewSchema.index({ isActive: 1, order: 1 });
reviewSchema.index({ source: 1, pending: 1, createdAt: -1 });
// One review per booking: a second submit (another tab, a double tap) is refused.
reviewSchema.index(
  { 'booking.kind': 1, 'booking.id': 1 },
  { unique: true, partialFilterExpression: { 'booking.id': { $exists: true } } },
);

export const ReviewModel = model<Review>('Review', reviewSchema);
