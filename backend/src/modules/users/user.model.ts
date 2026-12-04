import { Schema, model, type Types } from 'mongoose';

import { DEFAULT_ROLE, ROLES, type Role } from '../../core/auth/roles.js';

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
  /** Sessions issued before this were revoked on purpose by a password change. */
  passwordChangedAt?: Date;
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
    passwordChangedAt: { type: Date },
  },
  { timestamps: true },
);

export const UserModel = model<User>('User', userSchema);
