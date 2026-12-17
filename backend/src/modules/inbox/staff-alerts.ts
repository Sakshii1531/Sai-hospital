import type { Types } from 'mongoose';

import type { Permission } from '../../core/auth/permissions.js';
import { logger } from '../../core/logger.js';
import { RoleModel } from '../roles/role.model.js';
import { UserModel } from '../users/user.model.js';
import { inboxService } from './inbox.service.js';

export interface StaffAlert {
  /** Staff whose role grants any of these get it (the Super Admin always does). */
  permissions: Permission[];
  /** Where it happened: front desk staff, who work in one branch, only hear about theirs. */
  branchId?: string | Types.ObjectId;
  /** `staff.<what>`, e.g. "staff.appointment_booked". */
  event: string;
  title: string;
  body: string;
  /** An admin-panel page. */
  link: string;
  refId?: string;
  /** Never told about their own action. */
  exceptUserId?: string;
}

/** A role granting `x.manage` grants `x.view` too (as roles are normalised). */
const implied = (permissions: Permission[]) => [
  ...new Set(
    permissions.flatMap((p) =>
      p.endsWith('.view') ? [p, p.replace(/\.view$/, '.manage') as Permission] : [p],
    ),
  ),
];

/** Active admin-panel accounts that should hear about it. */
async function recipients(alert: StaffAlert): Promise<string[]> {
  const roles = await RoleModel.find({
    $or: [{ isSuperAdmin: true }, { permissions: { $in: implied(alert.permissions) } }],
  })
    .select('isSuperAdmin permissions')
    .lean()
    .exec();
  const frontDesk = new Set(
    roles
      .filter((r) => !r.isSuperAdmin && r.permissions.includes('front_desk.use'))
      .map((r) => r._id.toString()),
  );
  const users = await UserModel.find({
    role: 'admin',
    isActive: true,
    // No role: the first, seeded account, a Super Admin.
    $or: [{ roleId: { $in: roles.map((r) => r._id) } }, { roleId: { $exists: false } }],
  })
    .select('roleId branchId')
    .lean()
    .exec();
  const branch = alert.branchId?.toString();
  return users
    .filter((u) => {
      if (u._id.toString() === alert.exceptUserId) return false;
      // The front desk sees its own branch only.
      if (u.roleId && frontDesk.has(u.roleId.toString()) && branch && u.branchId)
        return u.branchId.toString() === branch;
      return true;
    })
    .map((u) => u._id.toString());
}

/**
 * Tells the staff who handle it that a patient did something (booked, cancelled, wrote a review…):
 * in the admin panel's bell, and by push on devices that switched it on. No email: these are
 * work items, seen in the panel. Never throws, so a problem here never fails the patient's action.
 */
export async function notifyStaff(alert: StaffAlert): Promise<void> {
  try {
    const ids = await recipients(alert);
    await Promise.all(
      ids.map((userId) =>
        inboxService.notify({
          userId,
          event: alert.event,
          title: alert.title,
          body: alert.body,
          link: alert.link,
          ...(alert.refId && { refId: alert.refId }),
        }),
      ),
    );
  } catch (err) {
    logger.error({ err, event: alert.event }, 'Could not notify staff');
  }
}
