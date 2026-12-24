import { Query, Schema, model, type Types } from 'mongoose';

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
  /** Staff sign in with it. Patients sign in by mobile OTP; for them it is an optional contact. */
  email?: string;
  /** Staff only: patients have no password. */
  passwordHash?: string;
  /** Patients: the verified mobile they sign in with: "9876543210", or "+14155550100" outside India. */
  mobile?: string;
  /** Account type: `patient`, or `admin` for every admin-panel (staff) account. */
  role: Role;
  /** Staff accounts: the admin role whose permissions they have. An admin without one is a Super Admin. */
  roleId?: Types.ObjectId;
  /** Front desk staff: the one branch they work at. */
  branchId?: Types.ObjectId;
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
  /** Sessions issued before this were ended on purpose: signed out everywhere, disabled... */
  sessionsEndedAt?: Date;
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

/**
 * Required for staff accounts, not for patients. Checked when an account is saved; updates
 * (where `this` is the query, not the account) leave it to the services.
 */
function staffOnly(this: unknown) {
  return !(this instanceof Query) && (this as User).role !== 'patient';
}

const userSchema = new Schema<User>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // Unique when present; patients may have none (see ensureUserIndexes for older databases).
    email: {
      type: String,
      lowercase: true,
      trim: true,
      required: staffOnly,
    },
    passwordHash: {
      type: String,
      select: false,
      required: staffOnly,
    },
    mobile: { type: String, trim: true },
    role: { type: String, enum: ROLES, default: DEFAULT_ROLE, required: true, index: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', index: { sparse: true } },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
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
    sessionsEndedAt: { type: Date },
    passwordResetTokenHash: { type: String, select: false, index: { sparse: true } },
    passwordResetExpiresAt: { type: Date, select: false },
    termsAcceptedAt: { type: Date },
    termsVersion: { type: String },
    deletedAt: { type: Date },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index({ mobile: 1 }, { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } });

export const UserModel = model<User>('User', userSchema);

/**
 * Databases created before mobile sign-in have `email_1` as a plain unique index, which treats
 * every account without an email as a duplicate. Replace it with the partial one above.
 */
export async function ensureUserIndexes() {
  const indexes = await UserModel.collection.indexes().catch(() => []);
  const email = indexes.find((i) => i.name === 'email_1');
  if (email && !email.partialFilterExpression) await UserModel.collection.dropIndex('email_1');
  await UserModel.createIndexes();
}
