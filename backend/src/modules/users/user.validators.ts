import { z } from 'zod';

import { ROLES } from '../../core/auth/roles.js';
import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, phoneSchema } from '../../core/http/schemas.js';
import { BLOOD_GROUPS, GENDERS } from './user.model.js';

/** Public shape of a user in every API response. */
export const UserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  role: z.enum(ROLES),
  isActive: z.boolean(),
  phone: z.string().optional(),
  dateOfBirth: z.string().optional(),
  gender: z.enum(GENDERS).optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  address: z.string().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  photoUrl: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type UserDto = z.infer<typeof UserSchema>;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  role: z.enum(ROLES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

/** An optional profile field: a value sets it, "" clears it, leaving it out keeps it. */
const clearable = <T extends z.ZodType>(schema: T) => schema.or(z.literal('')).optional();

const birthDateSchema = dateOnlySchema.refine((value) => {
  const date = Date.parse(value);
  return !Number.isNaN(date) && value >= '1900-01-01' && date <= Date.now();
}, 'Enter a real date of birth');

/** The signed-in user edits their own profile (not email, role or status). */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: clearable(phoneSchema),
    dateOfBirth: clearable(birthDateSchema),
    gender: clearable(z.enum(GENDERS)),
    bloodGroup: clearable(z.enum(BLOOD_GROUPS)),
    address: clearable(z.string().trim().max(300)),
    emergencyContactName: clearable(z.string().trim().max(100)),
    emergencyContactPhone: clearable(phoneSchema),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
