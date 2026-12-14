import { z } from 'zod';

import { PERMISSIONS } from '../../core/auth/permissions.js';
import { titleSchema } from '../../core/http/schemas.js';

export const PermissionSchema = z.enum(PERMISSIONS);

export const RoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  /** For the Super Admin role: every permission there is. */
  permissions: z.array(PermissionSchema),
  isSuperAdmin: z.boolean(),
  /** Staff accounts that have this role. */
  userCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RoleDto = z.infer<typeof RoleSchema>;

/** The role and permissions a session was issued with: the auth payload's `access`. */
export const AccessSchema = z.object({
  role: z.object({ id: z.string(), name: z.string(), isSuperAdmin: z.boolean() }).nullable(),
  permissions: z.array(PermissionSchema),
});
export type AccessDto = z.infer<typeof AccessSchema>;

export const PermissionCatalogueSchema = z.array(
  z.object({
    module: z.string(),
    label: z.string(),
    permissions: z.array(z.object({ key: PermissionSchema, label: z.string() })),
  }),
);

const fields = {
  name: titleSchema(2, 60),
  description: z.string().trim().max(300).or(z.literal('')).optional(),
  permissions: z.array(PermissionSchema).max(PERMISSIONS.length),
};

export const createRoleSchema = z.object(fields);
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
