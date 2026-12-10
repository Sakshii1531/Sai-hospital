import { Schema, model, type Types } from 'mongoose';

export interface WorkingHours {
  day: number;
  start: string;
  end: string;
}

export interface Leave {
  date: string;
  reason?: string;
}

/**
 * A phlebotomist who collects samples at patients' homes. A staff record the admin manages:
 * technicians do not sign in (the app has only the patient and admin panels).
 */
export interface Technician {
  _id: Types.ObjectId;
  name: string;
  phone: string;
  employeeCode: string;
  branchId: Types.ObjectId;
  /** Weekly working hours, hospital time. */
  schedule: WorkingHours[];
  /** Days off: no bookings are assigned on them. */
  leaves: Leave[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const technicianSchema = new Schema<Technician>(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    employeeCode: { type: String, required: true, trim: true, uppercase: true, unique: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    schedule: {
      type: [new Schema<WorkingHours>({ day: Number, start: String, end: String }, { _id: false })],
      default: [],
    },
    leaves: {
      type: [new Schema<Leave>({ date: String, reason: String }, { _id: false })],
      default: [],
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export const TechnicianModel = model<Technician>('Technician', technicianSchema);
