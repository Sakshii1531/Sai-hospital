import { Schema, model, type Types } from 'mongoose';

import { DEFAULT_ROLE, ROLES, type Role } from '../../core/auth/roles.js';

export interface User {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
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
  },
  { timestamps: true },
);

export const UserModel = model<User>('User', userSchema);
