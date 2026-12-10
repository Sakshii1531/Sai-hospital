import { Schema, model, type Types } from 'mongoose';

import { PERMISSIONS, type Permission } from '../../core/auth/permissions.js';

/**
 * An admin-panel role (Receptionist, Lab technician, Accountant…): a name and the permissions it
 * grants. Staff accounts point at one role. The one system role, Super Admin (`isSuperAdmin`),
 * always has every permission and cannot be edited or deleted.
 */
export interface Role {
  _id: Types.ObjectId;
  name: string;
  description?: string;
  permissions: Permission[];
  isSuperAdmin: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<Role>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 300 },
    permissions: { type: [{ type: String, enum: PERMISSIONS }], default: [] },
    isSuperAdmin: { type: Boolean, default: false },
  },
  { timestamps: true },
);
// Names are unique whatever their case ("Receptionist" and "receptionist" are the same role).
roleSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
// At most one Super Admin role.
roleSchema.index({ isSuperAdmin: 1 }, { unique: true, partialFilterExpression: { isSuperAdmin: true } });

export const RoleModel = model<Role>('Role', roleSchema);
