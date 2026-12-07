import { Schema, model, type Types } from 'mongoose';

import { DEFAULT_ROLE, ROLES, type Role } from '../../core/auth/roles.js';

/** Profile photo in public storage (see infra/storage.ts). */
export interface UserPhoto {
  key: string;
  provider: 'cloudinary' | 'local';
  url: string;
}

export const GENDERS = ['female', 'male', 'other'] as const;
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export interface User {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
  /** Optional profile details, filled in by the user. */
  phone?: string;
  /** "YYYY-MM-DD" */
  dateOfBirth?: string;
  gender?: (typeof GENDERS)[number];
  bloodGroup?: (typeof BLOOD_GROUPS)[number];
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  photo?: UserPhoto;
  /** Sessions issued before this were revoked on purpose by a password change. */
  passwordChangedAt?: Date;
  /** SHA-256 of the emailed reset token (the token itself is never stored), and its expiry. */
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  /** When the patient accepted the Terms of use and Privacy policy at sign-up, and which version. */
  termsAcceptedAt?: Date;
  termsVersion?: string;
  /** Set when the patient deleted their account: personal details are erased, records kept. */
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<User>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: DEFAULT_ROLE, required: true, index: true },
    isActive: { type: Boolean, default: true, required: true },
    phone: { type: String, trim: true },
    dateOfBirth: { type: String },
    gender: { type: String, enum: GENDERS },
    bloodGroup: { type: String, enum: BLOOD_GROUPS },
    address: { type: String, trim: true, maxlength: 300 },
    emergencyContactName: { type: String, trim: true, maxlength: 100 },
    emergencyContactPhone: { type: String, trim: true },
    photo: {
      type: new Schema<UserPhoto>(
        {
          key: { type: String, required: true },
          provider: { type: String, enum: ['cloudinary', 'local'], required: true },
          url: { type: String, required: true },
        },
        { _id: false },
      ),
      required: false,
    },
    passwordChangedAt: { type: Date },
    passwordResetTokenHash: { type: String, select: false, index: { sparse: true } },
    passwordResetExpiresAt: { type: Date, select: false },
    termsAcceptedAt: { type: Date },
    termsVersion: { type: String },
    deletedAt: { type: Date },
  },
  { timestamps: true },
);

export const UserModel = model<User>('User', userSchema);
