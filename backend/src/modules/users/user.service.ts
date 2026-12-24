import { Types } from 'mongoose';

import type { Role } from '../../core/auth/roles.js';
import { AppError, ErrorCode } from '../../core/errors.js';
import { imageExtension, storage } from '../../infra/storage.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import type { User } from './user.model.js';
import { userRepository, type NewUser } from './user.repository.js';
import type { ListUsersQuery, UpdateProfileInput, UserDto } from './user.validators.js';

export function toUserDto(user: User): UserDto {
  return {
    id: user._id.toString(),
    name: user.name,
    ...(user.email && { email: user.email }),
    ...(user.mobile && { mobile: user.mobile }),
    role: user.role,
    ...(user.roleId && { roleId: user.roleId.toString() }),
    ...(user.branchId && { branchId: user.branchId.toString() }),
    isActive: user.isActive,
    ...(user.phone && { phone: user.phone }),
    ...(user.dateOfBirth && { dateOfBirth: user.dateOfBirth }),
    ...(user.gender && { gender: user.gender }),
    ...(user.bloodGroup && { bloodGroup: user.bloodGroup }),
    ...(user.address && { address: user.address }),
    ...(user.emergencyContactName && { emergencyContactName: user.emergencyContactName }),
    ...(user.emergencyContactPhone && { emergencyContactPhone: user.emergencyContactPhone }),
    ...(user.photo && { photoUrl: user.photo.url }),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

/** What other modules (e.g. auth) need to verify credentials. */
export interface UserCredentials {
  id: string;
  role: Role;
  roleId?: string;
  isActive: boolean;
  /** Missing for patients, who sign in by mobile OTP. */
  passwordHash?: string;
}

export const userService = {
  async getById(id: string): Promise<UserDto> {
    const user = await userRepository.findById(id);
    if (!user) throw AppError.notFound('User not found');
    return toUserDto(user);
  },

  /** Several at once, by id, for lists. */
  async getByIds(ids: string[]): Promise<Map<string, UserDto>> {
    return new Map((await userRepository.findByIds(ids)).map((u) => [u._id.toString(), toUserDto(u)]));
  },

  async list({ page, limit, role, search }: ListUsersQuery) {
    const { items, total } = await userRepository.list({ role, search }, { page, limit });
    return { items: items.map(toUserDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async create(data: NewUser): Promise<UserDto> {
    if (data.email && (await userRepository.existsByEmail(data.email))) {
      throw AppError.conflict('An account with this email already exists');
    }
    if (data.mobile && (await userRepository.findByMobile(data.mobile))) {
      throw AppError.conflict('An account with this mobile number already exists');
    }
    return toUserDto(await userRepository.create(data));
  },

  /**
   * The patient who signs in with this verified mobile: the account that has it, else an older
   * account (from before mobile sign-in) with it as the profile phone, which then takes it as
   * its sign-in mobile. Null when the number is new.
   */
  async findPatientForMobile(mobile: string, displayPhone: string): Promise<UserDto | null> {
    const user = await userRepository.findByMobile(mobile);
    if (user) return toUserDto(user);
    const legacy = await userRepository.findLegacyPatientByPhone(mobile);
    if (!legacy) return null;
    const claimed = await userRepository.setMobile(
      legacy._id.toString(),
      mobile,
      legacy.phone ? undefined : displayPhone,
    );
    return claimed ? toUserDto(claimed) : null;
  },

  /** The same patient, only looked up: nothing is claimed, as nobody proved the number is theirs. */
  async lookupPatientByMobile(mobile: string): Promise<UserDto | null> {
    const user =
      (await userRepository.findByMobile(mobile)) ?? (await userRepository.findLegacyPatientByPhone(mobile));
    return user?.role === 'patient' ? toUserDto(user) : null;
  },

  /** Own profile: "" clears a field, an omitted field is left as it is. */
  async updateProfile(id: string, input: UpdateProfileInput): Promise<UserDto> {
    if (input.email !== undefined) {
      const current = await userRepository.findById(id);
      // Staff sign in with their email: only an administrator changes it.
      if (current && current.role !== 'patient') {
        throw AppError.forbidden('Ask an administrator to change the email you sign in with');
      }
      const taken = input.email && (await userRepository.findByEmailWithPassword(input.email));
      if (taken && taken._id.toString() !== id) {
        throw new AppError(409, ErrorCode.CONFLICT, 'Another account already uses this email', [
          { path: 'email', message: 'Another account already uses this email' },
        ]);
      }
    }
    const set: Record<string, string> = {};
    const unset: string[] = [];
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined) continue;
      if (value === '') unset.push(key);
      else set[key] = value;
    }
    const user = await userRepository.update(id, set, unset);
    if (!user) throw AppError.notFound('User not found');
    return toUserDto(user);
  },

  async findCredentialsById(id: string): Promise<UserCredentials | null> {
    const user = await userRepository.findByIdWithPassword(id);
    if (!user) return null;
    return {
      id: user._id.toString(),
      role: user.role,
      ...(user.roleId && { roleId: user.roleId.toString() }),
      isActive: user.isActive,
      passwordHash: user.passwordHash,
    };
  },

  setPasswordHash: (id: string, passwordHash: string) => userRepository.setPasswordHash(id, passwordHash),

  setPasswordResetToken: (id: string, tokenHash: string, expiresAt: Date) =>
    userRepository.setPasswordResetToken(id, tokenHash, expiresAt),

  resetPasswordByToken: (tokenHash: string, passwordHash: string) =>
    userRepository.resetPasswordByToken(tokenHash, passwordHash),

  /** Replaces the user's own photo; the old file is deleted once the new one is saved. */
  async setPhoto(id: string, file: { buffer: Buffer } | undefined): Promise<UserDto> {
    if (!file) throw AppError.badRequest('Attach a photo');
    const extension = imageExtension(file.buffer);
    if (!extension) throw AppError.badRequest('Upload a JPG, PNG or WebP image');

    const existing = await userRepository.findById(id);
    if (!existing) throw AppError.notFound('User not found');

    const photo = await storage.savePublicImage(file.buffer, { folder: 'users', extension });
    const user = await userRepository.update(id, { photo }, []);
    if (!user) {
      await storage.removePublicImage(photo);
      throw AppError.notFound('User not found');
    }
    if (existing.photo) await storage.removePublicImage(existing.photo).catch(() => undefined);
    return toUserDto(user);
  },

  async removePhoto(id: string): Promise<UserDto> {
    const existing = await userRepository.findById(id);
    if (!existing) throw AppError.notFound('User not found');
    if (!existing.photo) return toUserDto(existing);
    const user = await userRepository.update(id, {}, ['photo']);
    await storage.removePublicImage(existing.photo).catch(() => undefined);
    return toUserDto(user!);
  },

  /**
   * A deleted account: name and email are replaced (the email is free to register again),
   * personal details and the photo are erased, and the account can no longer sign in.
   * Visits, lab orders and payments stay, linked to this anonymous record (medical and tax
   * records must be kept).
   */
  async anonymize(id: string, unusablePasswordHash: string) {
    const existing = await userRepository.findById(id);
    if (!existing) throw AppError.notFound('User not found');
    await userRepository.anonymize(
      id,
      {
        name: 'Deleted user',
        email: `deleted-${id}@deleted.invalid`,
        passwordHash: unusablePasswordHash,
        passwordChangedAt: new Date(),
        isActive: false,
        deletedAt: new Date(),
      },
      [
        'phone',
        'dateOfBirth',
        'gender',
        'bloodGroup',
        'address',
        'emergencyContactName',
        'emergencyContactPhone',
        'photo',
        'mobile',
        'passwordResetTokenHash',
        'passwordResetExpiresAt',
      ],
    );
    if (existing.photo) await storage.removePublicImage(existing.photo).catch(() => undefined);
    return { email: existing.email };
  },

  /** The last moment every session of the account was ended on purpose, if ever. */
  async sessionsEndedAt(id: string) {
    const user = await userRepository.findById(id);
    const ended = [user?.passwordChangedAt, user?.sessionsEndedAt].flatMap((at) =>
      at ? [at.getTime()] : [],
    );
    return ended.length ? new Date(Math.max(...ended)) : undefined;
  },

  setSessionsEnded: (id: string, at = new Date()) => userRepository.setSessionsEnded(id, at),

  countByRole: (role: Role) => userRepository.countByRole(role),

  /** How many accounts have each admin role. */
  async countByRoleIds(roleIds: string[]) {
    const rows = await userRepository.countByRoleIds(roleIds);
    return new Map(rows.map((r) => [r._id.toString(), r.count]));
  },

  /** Admin-panel accounts, newest first. */
  async listStaff(query: { page: number; limit: number; search?: string; roleId?: string }) {
    const { items, total } = await userRepository.list(
      { staff: true, search: query.search, roleId: query.roleId },
      { page: query.page, limit: query.limit },
    );
    return { items: items.map(toUserDto), meta: buildPaginationMeta(query, total) };
  },

  /** A staff account's admin fields (not their own profile fields). A `branchId` of null clears it. */
  async updateStaff(
    id: string,
    set: { name?: string; roleId?: string; branchId?: string | null; isActive?: boolean; phone?: string },
  ) {
    const { roleId, branchId, ...rest } = set;
    const user = await userRepository.update(
      id,
      {
        ...rest,
        ...(roleId && { roleId: new Types.ObjectId(roleId) }),
        ...(branchId && { branchId: new Types.ObjectId(branchId) }),
      },
      branchId === null ? ['branchId'] : [],
    );
    if (!user) throw AppError.notFound('User not found');
    return toUserDto(user);
  },

  /** Super Admins: admin accounts with the Super Admin role, or with no role at all (seeded). */
  countActiveSuperAdmins: (superAdminRoleId: string) =>
    userRepository.countActiveSuperAdmins(superAdminRoleId),

  /** The account for an email address (any case), or null. */
  async findByEmail(email: string): Promise<UserDto | null> {
    const user = await userRepository.findByEmailWithPassword(email);
    return user ? toUserDto(user) : null;
  },

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const user = await userRepository.findByEmailWithPassword(email);
    if (!user) return null;
    return {
      id: user._id.toString(),
      role: user.role,
      ...(user.roleId && { roleId: user.roleId.toString() }),
      isActive: user.isActive,
      passwordHash: user.passwordHash,
    };
  },
};
