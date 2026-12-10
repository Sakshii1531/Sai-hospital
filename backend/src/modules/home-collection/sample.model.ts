import { Schema, model, type Types } from 'mongoose';

/**
 * One tube or container. A booking has one per sample type (tests sharing a type share it), so
 * samples move through the lab at their own pace.
 *
 *   pending_collection → collected | not_collected
 *   collected → received → processing → processing_completed → report_generated
 *   collected / received / processing → rejected (a replacement is created when recollection is asked)
 */
export const SAMPLE_STATUSES = [
  'pending_collection',
  'collected',
  'not_collected',
  'received',
  'processing',
  'processing_completed',
  'report_generated',
  'rejected',
  'cancelled',
] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];

export const SAMPLE_REJECTION_REASONS = [
  'insufficient',
  'damaged',
  'contaminated',
  'incorrectly_labelled',
  'unsuitable',
  'other',
] as const;
export type SampleRejectionReason = (typeof SAMPLE_REJECTION_REASONS)[number];

export interface Sample {
  _id: Types.ObjectId;
  bookingId: Types.ObjectId;
  /** Printed on the label, e.g. "HS-7KQ2XA9F". */
  sampleCode: string;
  sampleType: string;
  testIds: Types.ObjectId[];
  testNames: string[];
  status: SampleStatus;
  /** 1 for the first collection; replacements count up. */
  attempt: number;
  replacesId?: Types.ObjectId;
  replacedById?: Types.ObjectId;
  collectedAt?: Date;
  collectedBy?: Types.ObjectId;
  notCollectedReason?: string;
  receivedAt?: Date;
  receivedBy?: Types.ObjectId;
  rejection?: {
    reason: SampleRejectionReason;
    note?: string;
    recollect: boolean;
    at: Date;
    by: Types.ObjectId;
  };
  createdAt: Date;
  updatedAt: Date;
}

const sampleSchema = new Schema<Sample>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'HomeCollectionBooking', required: true, index: true },
    sampleCode: { type: String, required: true, unique: true },
    sampleType: { type: String, required: true },
    testIds: [{ type: Schema.Types.ObjectId, ref: 'DiagnosticTest' }],
    testNames: [{ type: String }],
    status: { type: String, enum: SAMPLE_STATUSES, default: 'pending_collection', index: true },
    attempt: { type: Number, default: 1 },
    replacesId: { type: Schema.Types.ObjectId },
    replacedById: { type: Schema.Types.ObjectId },
    collectedAt: { type: Date },
    collectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    notCollectedReason: { type: String },
    receivedAt: { type: Date },
    receivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejection: {
      type: new Schema(
        {
          reason: { type: String, enum: SAMPLE_REJECTION_REASONS },
          note: String,
          recollect: Boolean,
          at: Date,
          by: { type: Schema.Types.ObjectId, ref: 'User' },
        },
        { _id: false },
      ),
    },
  },
  { timestamps: true },
);

export const SampleModel = model<Sample>('HomeCollectionSample', sampleSchema);
