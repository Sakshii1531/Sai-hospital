import { Types } from 'mongoose';

import type { Role } from '../../core/auth/roles.js';
import { toSkip, type PaginationQuery } from '../../core/http/pagination.js';
import { UserModel, type User } from './user.model.js';

export interface NewUser {
  name: string;
  /** Required for staff; patients signing up by mobile have none. */
  email?: string;
  passwordHash?: string;
  /** Patients: the verified sign-in mobile (see core/mobile.ts). */
  mobile?: string;
  role?: Role;
  roleId?: Types.ObjectId;
  branchId?: Types.ObjectId;
  phone?: string;
  termsAcceptedAt?: Date;
  termsVersion?: string;
}

export interface UserListFilter {
  role?: Role;
  /** Admin-panel accounts only (every non-patient). */
  staff?: boolean;
  roleId?: string;
  search?: string;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildFilter({ role, staff, roleId, search }: UserListFilter) {
  const filter: Record<string, unknown> = {};
  if (role) filter.role = role;
  if (staff) filter.role = { $ne: 'patient' };
  if (roleId) filter.roleId = new Types.ObjectId(roleId);
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }, { mobile: pattern }, { phone: pattern }];
  }
  return filter;
}

/** Data access only: no business rules, no HTTP concerns. */
export const userRepository = {
  findById(id: string) {
    return UserModel.findById(id).lean<User>().exec();
  },

  findByIds(ids: string[]) {
    return UserModel.find({ _id: { $in: ids } })
      .lean<User[]>()
      .exec();
  },

  findByIdWithPassword(id: string) {
    return UserModel.findById(id).select('+passwordHash').lean<User>().exec();
  },

  update(id: string, set: Partial<User>, unset: string[]) {
    return UserModel.findByIdAndUpdate(
      id,
      {
        ...(Object.keys(set).length && { $set: set }),
        ...(unset.length && { $unset: Object.fromEntries(unset.map((k) => [k, 1])) }),
      },
      { new: true, runValidators: true },
    )
      .lean<User>()
      .exec();
  },

  /** Erases a deleted account's personal details; the record stays for visits and payments. */
  anonymize(id: string, set: Partial<User>, unset: string[]) {
    return UserModel.updateOne(
      { _id: id },
      { $set: set, $unset: Object.fromEntries(unset.map((k) => [k, 1])) },
    ).exec();
  },

  async setPasswordHash(id: string, passwordHash: string) {
    await UserModel.updateOne({ _id: id }, { passwordHash, passwordChangedAt: new Date() }).exec();
  },

  async setSessionsEnded(id: string, at: Date) {
    await UserModel.updateOne({ _id: id }, { sessionsEndedAt: at }).exec();
  },

  async setPasswordResetToken(id: string, tokenHash: string, expiresAt: Date) {
    await UserModel.updateOne(
      { _id: id },
      { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt },
    ).exec();
  },

  /**
   * Uses a reset token: sets the new password and clears the token in one atomic step, so a
   * token works once. Returns the user's id, or null if the token is unknown or expired.
   */
  async resetPasswordByToken(tokenHash: string, passwordHash: string) {
    const user = await UserModel.findOneAndUpdate(
      { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: { $gt: new Date() } },
      {
        $set: { passwordHash, passwordChangedAt: new Date() },
        $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
      },
    )
      .select('_id isActive')
      .lean<Pick<User, '_id' | 'isActive'>>()
      .exec();
    return user ? { id: user._id.toString(), isActive: user.isActive } : null;
  },

  findByEmailWithPassword(email: string) {
    return UserModel.findOne({ email: email.toLowerCase() }).select('+passwordHash').lean<User>().exec();
  },

  findByMobile(mobile: string) {
    return UserModel.findOne({ mobile }).lean<User>().exec();
  },

  /**
   * An older patient account (from before mobile sign-in) whose profile phone is this number,
   * in any common spelling ("+91 98765 43210", "098765-43210"…). The most recently used wins.
   */
  findLegacyPatientByPhone(mobile: string) {
    // Outside India the country code must be there too: the same digits are someone else's elsewhere.
    const abroad = mobile.startsWith('+');
    const digits = mobile.replace('+', '').split('').join('[\\s-]*');
    return UserModel.findOne({
      role: 'patient',
      mobile: { $exists: false },
      deletedAt: { $exists: false },
      phone: new RegExp(abroad ? `^\\+${digits}$` : `^(?:\\+?91[\\s-]*|0)?${digits}$`),
    })
      .sort({ updatedAt: -1 })
      .lean<User>()
      .exec();
  },

  setMobile(id: string, mobile: string, phone?: string) {
    return UserModel.findByIdAndUpdate(id, { mobile, ...(phone && { phone }) }, { new: true })
      .lean<User>()
      .exec();
  },

  async existsByEmail(email: string) {
    return (await UserModel.exists({ email: email.toLowerCase() })) !== null;
  },

  countByRole(role: Role) {
    return UserModel.countDocuments({ role }).exec();
  },

  countByRoleIds(roleIds: string[]) {
    return UserModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      {
        $match: {
          roleId: { $in: roleIds.map((id) => new Types.ObjectId(id)) },
          deletedAt: { $exists: false },
        },
      },
      { $group: { _id: '$roleId', count: { $sum: 1 } } },
    ]).exec();
  },

  countActiveSuperAdmins(superAdminRoleId: string) {
    return UserModel.countDocuments({
      role: { $ne: 'patient' },
      isActive: true,
      $or: [{ roleId: new Types.ObjectId(superAdminRoleId) }, { roleId: { $exists: false } }],
    }).exec();
  },

  async create(data: NewUser): Promise<User> {
    const doc = await UserModel.create(data);
    return doc.toObject();
  },

  async list(filter: UserListFilter, pagination: PaginationQuery) {
    const query = buildFilter(filter);
    const [items, total] = await Promise.all([
      UserModel.find(query)
        .sort({ createdAt: -1 })
        .skip(toSkip(pagination))
        .limit(pagination.limit)
        .lean<User[]>()
        .exec(),
      UserModel.countDocuments(query).exec(),
    ]);
    return { items, total };
  },
};
