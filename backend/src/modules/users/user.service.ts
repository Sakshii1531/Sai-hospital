import type { Role } from '../../core/auth/roles.js';
import { AppError } from '../../core/errors.js';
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

  async passwordChangedAt(id: string) {
    return (await userRepository.findById(id))?.passwordChangedAt;
  },

  countByRole: (role: Role) => userRepository.countByRole(role),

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
