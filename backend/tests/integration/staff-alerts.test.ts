import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';

import type { Permission } from '../../src/core/auth/permissions.js';
import { InboxModel } from '../../src/modules/inbox/inbox.model.js';
import { notifyStaff } from '../../src/modules/inbox/staff-alerts.js';
import { RoleModel } from '../../src/modules/roles/role.model.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { useTestDatabase } from '../helpers/db.js';

useTestDatabase();

const branchA = new Types.ObjectId();
const branchB = new Types.ObjectId();

async function staff() {
  const role = async (name: string, permissions: Permission[], isSuperAdmin = false) =>
    (await RoleModel.create({ name, permissions, isSuperAdmin }))._id;
  const superAdmin = await role('Super Admin', [], true);
  const reception = await role('Reception', ['front_desk.use']);
  const lab = await role('Lab', ['lab_orders.manage']);
  const doctor = await role('Doctor', ['appointments.view', 'teleconsult.conduct']);
  const members = await role('Members', ['memberships.manage']);
  const user = async (name: string, extra: Record<string, unknown> = {}) =>
    (
      await UserModel.create({
        name,
        email: `${name}@example.com`,
        role: 'admin',
        passwordHash: 'x',
        ...extra,
      })
    )._id.toString();
  return {
    seeded: await user('seeded'), // no role: the first account, a Super Admin
    owner: await user('owner', { roleId: superAdmin }),
    receptionA: await user('receptiona', { roleId: reception, branchId: branchA }),
    receptionB: await user('receptionb', { roleId: reception, branchId: branchB }),
    lab: await user('lab', { roleId: lab, branchId: branchB }),
    doctor: await user('doctor', { roleId: doctor }),
    members: await user('members', { roleId: members }),
    inactive: await user('inactive', { roleId: lab, isActive: false }),
    patient: (
      await UserModel.create({ name: 'Asha', email: 'asha@example.com', role: 'patient' })
    )._id.toString(),
  };
}

const told = async (event: string) =>
  (await InboxModel.find({ event }).select('userId').lean().exec()).map((m) => m.userId.toString()).sort();

describe('staff alerts', () => {
  it('go to the staff whose role handles it; the front desk hears about its own branch only', async () => {
    const s = await staff();
    await notifyStaff({
      permissions: ['lab_orders.manage', 'front_desk.use'],
      branchId: branchA,
      event: 'staff.lab_order_ordered',
      title: 'New lab order',
      body: 'LAB-1: CBC',
      link: '/admin/lab-orders',
    });
    // Lab staff see every branch; reception B and the doctor don't; never the inactive or a patient.
    expect(await told('staff.lab_order_ordered')).toEqual([s.seeded, s.owner, s.receptionA, s.lab].sort());

    const [message] = await InboxModel.find({ event: 'staff.lab_order_ordered', userId: s.lab })
      .lean()
      .exec();
    expect(message).toMatchObject({ title: 'New lab order', link: '/admin/lab-orders' });
    // In the panel (and push when switched on), never by email.
    expect(message!.deliveries.map((d) => d.channel)).toEqual(['in_app']);
  });

  it('"view" reaches roles that only list "manage"', async () => {
    const s = await staff();
    await notifyStaff({
      permissions: ['memberships.view'],
      event: 'staff.membership_bought',
      title: 'New member',
      body: 'MEM-AAAA-BBBB bought Gold',
      link: '/admin/members',
    });
    expect(await told('staff.membership_bought')).toEqual([s.seeded, s.owner, s.members].sort());
  });

  it('skips whoever did it', async () => {
    const s = await staff();
    await notifyStaff({
      permissions: ['lab_orders.manage'],
      event: 'staff.x',
      title: 't',
      body: 'b',
      link: '/admin',
      exceptUserId: s.lab,
    });
    expect(await told('staff.x')).toEqual([s.seeded, s.owner].sort());
  });
});
