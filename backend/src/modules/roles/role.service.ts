import { PERMISSION_GROUPS, PERMISSIONS, type Permission } from '../../core/auth/permissions.js';
import type { Role as AccountRole } from '../../core/auth/roles.js';
import { AppError } from '../../core/errors.js';
import { userService } from '../users/index.js';
import type { Role } from './role.model.js';
import { roleRepository } from './role.repository.js';
import type { AccessDto, CreateRoleInput, RoleDto, UpdateRoleInput } from './role.validators.js';

/**
 * Keeps a role's permissions consistent: known keys only, in catalogue order, and "manage"
 * always comes with the module's "view" (you can't edit what you can't see).
 */
export function normalizePermissions(permissions: readonly string[]): Permission[] {
  const set = new Set(permissions);
  for (const p of [...set]) {
    const [module, action] = p.split('.');
    if (action === 'manage' && PERMISSIONS.includes(`${module}.view` as Permission))
      set.add(`${module}.view`);
  }
  if (set.has('users.manage') || set.has('roles.manage')) set.add('users.view');
  return PERMISSIONS.filter((p) => set.has(p));
}

const permissionsOf = (role: Role): Permission[] =>
  role.isSuperAdmin ? [...PERMISSIONS] : normalizePermissions(role.permissions);

function toRoleDto(role: Role, userCount: number): RoleDto {
  return {
    id: role._id.toString(),
    name: role.name,
    ...(role.description && { description: role.description }),
    permissions: permissionsOf(role),
    isSuperAdmin: role.isSuperAdmin,
    userCount,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  };
}

/** A role may only hand out permissions its author holds, so nobody can grant themselves more. */
function assertCanGrant(granted: Permission[], actorPermissions: readonly Permission[]) {
  const missing = granted.filter((p) => !actorPermissions.includes(p));
  if (missing.length) {
    throw AppError.forbidden(`You can't grant permissions you don't have yourself: ${missing.join(', ')}`);
  }
}

/**
 * The front desk works in one branch and sees no clinical details. Every other permission shows all
 * branches, so a role with both would undo that without anyone noticing.
 */
function assertFrontDeskAlone(permissions: Permission[]) {
  if (permissions.includes('front_desk.use') && permissions.length > 1)
    throw AppError.badRequest('Front desk access cannot be combined with other permissions', [
      { path: 'permissions', message: 'Choose front desk access alone, or other permissions without it' },
    ]);
}

const NO_ACCESS: AccessDto = { role: null, permissions: [] };

export const roleService = {
  catalogue: () => PERMISSION_GROUPS,

  /**
   * What an account may do in the admin panel. Patients: nothing. Panel accounts: their role's
   * permissions; an admin account without a role (the first, seeded one) is a Super Admin.
   * A role that no longer exists grants nothing.
   */
  async resolveAccess(user: { role: AccountRole; roleId?: string }): Promise<AccessDto> {
    if (user.role === 'patient') return NO_ACCESS;
    const role = user.roleId ? await roleRepository.findById(user.roleId) : await roleRepository.superAdmin();
    if (!role) return NO_ACCESS;
    return {
      role: { id: role._id.toString(), name: role.name, isSuperAdmin: role.isSuperAdmin },
      permissions: permissionsOf(role),
    };
  },

  async list(): Promise<RoleDto[]> {
    await roleRepository.superAdmin(); // so it is always listed and can be assigned
    const roles = await roleRepository.list();
    const counts = await userService.countByRoleIds(roles.map((r) => r._id.toString()));
    return roles.map((r) => toRoleDto(r, counts.get(r._id.toString()) ?? 0));
  },

  async getById(id: string): Promise<RoleDto> {
    const role = await roleRepository.findById(id);
    if (!role) throw AppError.notFound('Role not found');
    const counts = await userService.countByRoleIds([id]);
    return toRoleDto(role, counts.get(id) ?? 0);
  },

  /** The role a staff account is being given: it must exist. Super Admin only by a Super Admin. */
  async assertAssignable(roleId: string, actorPermissions: readonly Permission[]) {
    const role = await roleRepository.findById(roleId);
    if (!role)
      throw AppError.badRequest('Choose a role', [{ path: 'roleId', message: 'This role no longer exists' }]);
    assertCanGrant(permissionsOf(role), actorPermissions);
    return role;
  },

  /** Whether the role is the front desk's, whose accounts each work at one branch. */
  async isFrontDesk(roleId: string | undefined) {
    const role = roleId ? await roleRepository.findById(roleId) : null;
    return role !== null && !role.isSuperAdmin && permissionsOf(role).includes('front_desk.use');
  },

  async create(input: CreateRoleInput, actorPermissions: readonly Permission[]) {
    const permissions = normalizePermissions(input.permissions);
    assertFrontDeskAlone(permissions);
    assertCanGrant(permissions, actorPermissions);
    if (await roleRepository.nameTaken(input.name))
      throw AppError.conflict('A role with this name already exists');
    const role = await roleRepository.create({
      name: input.name,
      permissions,
      ...(input.description && { description: input.description }),
    });
    return toRoleDto(role, 0);
  },

  async update(id: string, input: UpdateRoleInput, actorPermissions: readonly Permission[]) {
    const existing = await roleRepository.findById(id);
    if (!existing) throw AppError.notFound('Role not found');
    if (existing.isSuperAdmin) throw AppError.forbidden('The Super Admin role cannot be changed');

    const set: Partial<Role> = {};
    const unset: string[] = [];
    if (input.name !== undefined) {
      if (await roleRepository.nameTaken(input.name, id)) {
        throw AppError.conflict('A role with this name already exists');
      }
      set.name = input.name;
    }
    if (input.description !== undefined) {
      if (input.description) set.description = input.description;
      else unset.push('description');
    }
    if (input.permissions !== undefined) {
      set.permissions = normalizePermissions(input.permissions);
      assertFrontDeskAlone(set.permissions);
      // Changing what a role grants, either way, touches only permissions the author holds.
      const before = permissionsOf(existing);
      const changed = PERMISSIONS.filter((p) => before.includes(p) !== set.permissions!.includes(p));
      assertCanGrant(changed, actorPermissions);
    }
    const role = await roleRepository.update(id, set, unset);
    if (!role) throw AppError.notFound('Role not found');
    return this.getById(role._id.toString());
  },

  async remove(id: string) {
    const existing = await roleRepository.findById(id);
    if (!existing) throw AppError.notFound('Role not found');
    if (existing.isSuperAdmin) throw AppError.forbidden('The Super Admin role cannot be deleted');
    const count = (await userService.countByRoleIds([id])).get(id) ?? 0;
    if (count > 0) {
      throw AppError.conflict(
        `${count} staff account${count === 1 ? ' has' : 's have'} this role. Give them another role first.`,
      );
    }
    await roleRepository.remove(id);
  },
};
