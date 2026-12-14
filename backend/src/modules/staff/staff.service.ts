import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { authService, hashPassword } from '../auth/index.js';
import { branchService } from '../branches/index.js';
import { roleService } from '../roles/index.js';
import { userService, type UserDto } from '../users/index.js';
import type {
  CreateStaffInput,
  ListStaffQuery,
  SetStaffPasswordInput,
  UpdateStaffInput,
} from './staff.validators.js';

/** The staff account being changed. Patients are never managed here. */
async function loadStaff(id: string) {
  const user = await userService.getById(id);
  if (user.role === 'patient') throw AppError.notFound('Staff account not found');
  return user;
}

/** Only someone holding every permission of the account's current role may change that account. */
async function assertCanManage(target: UserDto, actor: AuthUser) {
  const { permissions } = await roleService.resolveAccess(target);
  if (permissions.some((p) => !actor.permissions.includes(p))) {
    throw AppError.forbidden("You can't change an account that has more permissions than you");
  }
}

/** Refuses a change that would leave nobody able to manage everything. */
async function assertSuperAdminRemains(target: UserDto) {
  const access = await roleService.resolveAccess(target);
  if (!target.isActive || !access.role?.isSuperAdmin) return;
  if ((await userService.countActiveSuperAdmins(access.role.id)) <= 1) {
    throw AppError.conflict('This is the last active Super Admin. Make another account Super Admin first.');
  }
}

/** The branch to keep on an account with this role: only the front desk has one, and must. */
async function branchForRole(roleId: string | undefined, branchId: string | undefined) {
  if (!(await roleService.isFrontDesk(roleId))) return undefined;
  if (!branchId)
    throw AppError.badRequest('Choose the branch this front desk account works at', [
      { path: 'branchId', message: 'Choose a branch' },
    ]);
  await branchService.assertAssignable(branchId);
  return branchId;
}

export const staffService = {
  list: (query: ListStaffQuery) => userService.listStaff(query),

  async getById(id: string) {
    return loadStaff(id);
  },

  /** A new admin-panel account. Public sign-up only ever creates patients. */
  async create(input: CreateStaffInput, actor: AuthUser) {
    await roleService.assertAssignable(input.roleId, actor.permissions);
    const branchId = await branchForRole(input.roleId, input.branchId);
    return userService.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      role: 'admin',
      roleId: new Types.ObjectId(input.roleId),
      ...(branchId && { branchId: new Types.ObjectId(branchId) }),
      ...(input.phone && { phone: input.phone }),
    });
  },

  async update(id: string, input: UpdateStaffInput, actor: AuthUser) {
    const target = await loadStaff(id);
    const self = id === actor.id;
    if (self && (input.roleId !== undefined || input.isActive === false)) {
      throw AppError.forbidden("You can't change your own role or disable your own account");
    }
    await assertCanManage(target, actor);

    const roleChanges = input.roleId !== undefined && input.roleId !== target.roleId;
    if (roleChanges) await roleService.assertAssignable(input.roleId!, actor.permissions);
    if (roleChanges || input.isActive === false) await assertSuperAdminRemains(target);

    // Only when the role or branch is being changed: disabling an account must always work.
    const placed = roleChanges || input.branchId !== undefined;
    const branchId = placed
      ? ((await branchForRole(input.roleId ?? target.roleId, input.branchId ?? target.branchId)) ?? null)
      : undefined;

    const updated = await userService.updateStaff(id, { ...input, branchId });
    // A disabled account or a new role: end its sessions, so it signs in again with what it has now.
    if (roleChanges || (input.isActive === false && target.isActive)) await authService.logoutAll(id);
    return updated;
  },

  async setPassword(id: string, { password }: SetStaffPasswordInput, actor: AuthUser) {
    const target = await loadStaff(id);
    if (id === actor.id) throw AppError.badRequest('Change your own password from your profile');
    await assertCanManage(target, actor);
    await userService.setPasswordHash(id, await hashPassword(password));
    await authService.logoutAll(id);
  },
};
