import type { Role } from '../../core/auth/roles.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import type { User } from './user.model.js';
import { userRepository, type NewUser } from './user.repository.js';
import type { ListUsersQuery, UserDto } from './user.validators.js';

export function toUserDto(user: User): UserDto {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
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
