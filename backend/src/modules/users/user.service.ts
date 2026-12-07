import type { Role } from '../../core/auth/roles.js';
import { AppError } from '../../core/errors.js';
import { imageExtension, storage } from '../../infra/storage.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import type { User } from './user.model.js';
import { userRepository, type NewUser } from './user.repository.js';
import type { ListUsersQuery, UpdateProfileInput, UserDto } from './user.validators.js';

export function toUserDto(user: User): UserDto {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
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
  isActive: boolean;
  passwordHash: string;
}

export const userService = {
  async getById(id: string): Promise<UserDto> {
    const user = await userRepository.findById(id);
    if (!user) throw AppError.notFound('User not found');
    return toUserDto(user);
  },

  async list({ page, limit, role, search }: ListUsersQuery) {
    const { items, total } = await userRepository.list({ role, search }, { page, limit });
    return { items: items.map(toUserDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async create(data: NewUser): Promise<UserDto> {
    if (await userRepository.existsByEmail(data.email)) {
      throw AppError.conflict('An account with this email already exists');
    }
    return toUserDto(await userRepository.create(data));
  },

  /** Own profile: "" clears a field, an omitted field is left as it is. */
  async updateProfile(id: string, input: UpdateProfileInput): Promise<UserDto> {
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
        'passwordResetTokenHash',
        'passwordResetExpiresAt',
      ],
    );
    if (existing.photo) await storage.removePublicImage(existing.photo).catch(() => undefined);
    return { email: existing.email };
  },

  async passwordChangedAt(id: string) {
    return (await userRepository.findById(id))?.passwordChangedAt;
  },

  countByRole: (role: Role) => userRepository.countByRole(role),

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
      isActive: user.isActive,
      passwordHash: user.passwordHash,
    };
  },
};
