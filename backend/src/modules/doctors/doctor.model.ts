import { Schema, model, type Types } from 'mongoose';

/** A recurring weekly working window, in hospital time. */
export interface ScheduleWindow {
  day: number; // 0 = Sunday … 6 = Saturday
  start: string; // "09:00"
  end: string; // "13:00"
}

/** Profile photo in public storage (see infra/storage.ts). */
export interface DoctorPhoto {
  key: string;
  provider: 'cloudinary' | 'local';
  url: string;
}

export interface Doctor {
  _id: Types.ObjectId;
  name: string;
  email?: string;
  phone?: string;
  branchId: Types.ObjectId;
  departmentId: Types.ObjectId;
  qualification: string;
  specialization?: string;
  experienceYears: number;
  consultationFee: number;
  slotMinutes: number;
  schedule: ScheduleWindow[];
  bio?: string;
  photo?: DoctorPhoto;
  /** Takes online video consultations (in the same schedule as clinic visits). */
  offersVideo: boolean;
  /** Enabled by the admin for house calls: patients can book a home visit with this doctor. */
  offersHomeVisit: boolean;
  /** Weekly hours for home visits, apart from the clinic hours (they never overlap). */
  homeVisitSchedule: ScheduleWindow[];
  /** This doctor's home-visit fee (rupees); none: the area's or the hospital's default. */
  homeVisitFee?: number | null;
  /** The admin-panel (staff) account this doctor signs in with, to run video consultations. */
  userId?: Types.ObjectId | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const doctorSchema = new Schema<Doctor>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    qualification: { type: String, required: true, trim: true },
    specialization: { type: String, trim: true },
    experienceYears: { type: Number, required: true, min: 0 },
    consultationFee: { type: Number, required: true, min: 0 },
    slotMinutes: { type: Number, required: true, default: 15 },
    schedule: [
      {
        _id: false,
        day: { type: Number, required: true, min: 0, max: 6 },
        start: { type: String, required: true },
        end: { type: String, required: true },
      },
    ],
    bio: { type: String, trim: true },
    photo: {
      type: new Schema<DoctorPhoto>(
        {
          key: { type: String, required: true },
          provider: { type: String, enum: ['cloudinary', 'local'], required: true },
          url: { type: String, required: true },
        },
        { _id: false },
      ),
      required: false,
    },
    offersVideo: { type: Boolean, default: false },
    offersHomeVisit: { type: Boolean, default: false },
    homeVisitSchedule: [
      {
        _id: false,
        day: { type: Number, required: true, min: 0, max: 6 },
        start: { type: String, required: true },
        end: { type: String, required: true },
      },
    ],
    homeVisitFee: { type: Number, min: 0, default: null },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: undefined },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

// One staff account is one doctor (null / missing: not linked).
doctorSchema.index(
  { userId: 1 },
  {
    unique: true,
    partialFilterExpression: { userId: { $type: 'objectId' } },
    name: 'one_doctor_per_account',
  },
);

export const DoctorModel = model<Doctor>('Doctor', doctorSchema);
