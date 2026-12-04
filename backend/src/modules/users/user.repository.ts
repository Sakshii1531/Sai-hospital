import type { Role } from '../../core/auth/roles.js';
import { toSkip, type PaginationQuery } from '../../core/http/pagination.js';
import { UserModel, type User } from './user.model.js';

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  role?: Role;
}

export interface UserListFilter {
  role?: Role;
  search?: string;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildFilter({ role, search }: UserListFilter) {
  const filter: Record<string, unknown> = {};
  if (role) filter.role = role;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  return filter;
}

/** Data access only: no business rules, no HTTP concerns. */
export const userRepository = {
  findById(id: string) {
    return UserModel.findById(id).lean<User>().exec();
  },

  findByEmailWithPassword(email: string) {
    return UserModel.findOne({ email: email.toLowerCase() }).select('+passwordHash').lean<User>().exec();
  },

  async existsByEmail(email: string) {
    return (await UserModel.exists({ email: email.toLowerCase() })) !== null;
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
