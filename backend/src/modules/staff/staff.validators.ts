import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { emailSchema, objectIdSchema, phoneSchema } from '../../core/http/schemas.js';

const passwordSchema = z.string().min(8, 'Password must be at least 8 characters').max(72);

export const listStaffQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(100).optional(),
  roleId: objectIdSchema.optional(),
});
export type ListStaffQuery = z.infer<typeof listStaffQuerySchema>;

/** A Super Admin (or anyone with users.manage) creates a staff account for the admin panel. */
export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  password: passwordSchema,
  roleId: objectIdSchema,
  phone: phoneSchema.optional(),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;

export const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    roleId: objectIdSchema,
    isActive: z.boolean(),
    phone: phoneSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;

export const setStaffPasswordSchema = z.object({ password: passwordSchema });
export type SetStaffPasswordInput = z.infer<typeof setStaffPasswordSchema>;
