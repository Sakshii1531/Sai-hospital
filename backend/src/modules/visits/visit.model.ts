import { Schema, model, type Types } from 'mongoose';

import { prescriptionContent, type PrescriptionContent } from '../teleconsult/index.js';

/**
 * What the doctor writes about one hospital visit: private notes and the prescription. One per
 * appointment. Video consultations keep theirs with the consultation. The patient's name is not
 * stored here: it is read from the visit, so deleting an account anonymises this too.
 */
export interface VisitRecord {
  _id: Types.ObjectId;
  appointmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  /** For the doctor only. Never sent to the patient or the front desk. */
  doctorNotes?: string;
  prescription?: PrescriptionContent & { version: number; issuedAt: Date; updatedAt: Date };
  createdAt: Date;
  updatedAt: Date;
}

const visitRecordSchema = new Schema<VisitRecord>(
  {
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    doctorNotes: { type: String, trim: true },
    prescription: {
      type: new Schema(
        {
          ...prescriptionContent,
          version: { type: Number, default: 1 },
          issuedAt: { type: Date, required: true },
          updatedAt: { type: Date, required: true },
        },
        { _id: false },
      ),
    },
  },
  { timestamps: true },
);

export const VisitRecordModel = model<VisitRecord>('VisitRecord', visitRecordSchema);
