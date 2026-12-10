import { Schema, model, type Types } from 'mongoose';

/** uploaded → approved (released: only approved reports reach the patient); or rejected. */
export const REPORT_STATUSES = ['uploaded', 'approved', 'rejected'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export interface CollectionReport {
  _id: Types.ObjectId;
  bookingId: Types.ObjectId;
  /** The booking's tests this file reports on (one file can cover several). */
  testIds: Types.ObjectId[];
  testNames: string[];
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  provider: 'cloudinary' | 'local';
  status: ReportStatus;
  uploadedBy: Types.ObjectId;
  uploadedAt: Date;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: Types.ObjectId;
  rejectedAt?: Date;
  rejectionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<CollectionReport>(
  {
    bookingId: { type: Schema.Types.ObjectId, ref: 'HomeCollectionBooking', required: true, index: true },
    testIds: [{ type: Schema.Types.ObjectId, ref: 'DiagnosticTest' }],
    testNames: [{ type: String }],
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    storageKey: { type: String, required: true },
    provider: { type: String, enum: ['cloudinary', 'local'], required: true },
    status: { type: String, enum: REPORT_STATUSES, default: 'uploaded', index: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: () => new Date() },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    rejectionNote: { type: String },
  },
  { timestamps: true },
);

export const CollectionReportModel = model<CollectionReport>('HomeCollectionReport', reportSchema);
