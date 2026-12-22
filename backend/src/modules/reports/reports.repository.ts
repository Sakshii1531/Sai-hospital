import { Types, type PipelineStage } from 'mongoose';

import { HOSPITAL_UTC_OFFSET_MINUTES } from '../../config/constants.js';
import { AppointmentModel } from '../appointments/appointment.model.js';
import { DepartmentModel } from '../departments/department.model.js';
import { DoctorModel } from '../doctors/doctor.model.js';
import { LabOrderModel } from '../lab-orders/lab-order.model.js';
import { MembershipModel } from '../memberships/membership.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { splitByPart } from '../payments/payment.repository.js';
import { UserModel } from '../users/user.model.js';

/**
 * Read-only aggregations for admin reports. Reports cut across modules (visits, payments, lab,
 * patients), so this reads their collections directly instead of going through each service.
 */

/** "+05:30": the hospital's offset, for grouping instants by hospital date. */
const TZ = (() => {
  const m = HOSPITAL_UTC_OFFSET_MINUTES;
  const sign = m < 0 ? '-' : '+';
  const abs = Math.abs(m);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
})();

export interface Range {
  /** Hospital dates, inclusive. */
  from: string;
  to: string;
  /** The same range as instants [start, end). */
  start: Date;
  end: Date;
  branchId?: string;
}

const branch = (r: Range) => (r.branchId ? { branchId: new Types.ObjectId(r.branchId) } : {});
const paidIn = (r: Range) => ({ status: 'paid', paidAt: { $gte: r.start, $lt: r.end }, ...branch(r) });
const visitsIn = (r: Range) => ({ date: { $gte: r.from, $lte: r.to }, ...branch(r) });

type KeyCount = { _id: string; count: number; total: number };

export const reportsRepository = {
  async revenue(r: Range) {
    const [byPurpose, byMethod, daily] = await Promise.all(
      [
        // A combined payment counts each item it paid for under that item's kind.
        [
          ...splitByPart,
          { $group: { _id: '$line.purpose', total: { $sum: '$line.amount' }, count: { $sum: 1 } } },
        ],
        [{ $group: { _id: '$method', total: { $sum: '$amount' }, count: { $sum: 1 } } }],
        [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidAt', timezone: TZ } },
              total: { $sum: '$amount' },
              count: { $sum: 1 },
            },
          },
        ],
      ].map((stages) =>
        PaymentModel.aggregate<KeyCount>([{ $match: paidIn(r) }, ...(stages as PipelineStage[])]).exec(),
      ),
    );
    return { byPurpose: byPurpose!, byMethod: byMethod!, daily: daily! };
  },

  async visits(r: Range) {
    const [byStatus, daily, byDepartment, byDoctor] = await Promise.all([
      AppointmentModel.aggregate<KeyCount>([
        { $match: visitsIn(r) },
        { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: 0 } } },
      ]).exec(),
      AppointmentModel.aggregate<KeyCount>([
        { $match: { ...visitsIn(r), status: { $ne: 'cancelled' } } },
        { $group: { _id: '$date', count: { $sum: 1 }, total: { $sum: 0 } } },
      ]).exec(),
      AppointmentModel.aggregate<{ _id: Types.ObjectId; name: string; visits: number; completed: number }>([
        { $match: { ...visitsIn(r), status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: '$departmentId',
            visits: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          },
        },
        {
          $lookup: { from: DepartmentModel.collection.name, localField: '_id', foreignField: '_id', as: 'd' },
        },
        { $set: { name: { $ifNull: [{ $first: '$d.name' }, 'Unknown'] } } },
        { $project: { d: 0 } },
        { $sort: { visits: -1, name: 1 } },
      ]).exec(),
      AppointmentModel.aggregate<{
        _id: Types.ObjectId;
        name: string;
        department: string;
        visits: number;
        completed: number;
        noShow: number;
        feesCollected: number;
      }>([
        { $match: { ...visitsIn(r), status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: '$doctorId',
            departmentId: { $first: '$departmentId' },
            visits: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
            noShow: { $sum: { $cond: [{ $in: ['$status', ['no_show', 'missed', 'expired']] }, 1, 0] } },
            feesCollected: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$fee', 0] } },
          },
        },
        { $sort: { visits: -1, feesCollected: -1 } },
        { $limit: 10 },
        { $lookup: { from: DoctorModel.collection.name, localField: '_id', foreignField: '_id', as: 'doc' } },
        {
          $lookup: {
            from: DepartmentModel.collection.name,
            localField: 'departmentId',
            foreignField: '_id',
            as: 'dep',
          },
        },
        {
          $set: {
            name: { $ifNull: [{ $first: '$doc.name' }, 'Unknown'] },
            department: { $ifNull: [{ $first: '$dep.name' }, ''] },
          },
        },
        { $project: { doc: 0, dep: 0, departmentId: 0 } },
      ]).exec(),
    ]);
    return { byStatus, daily, byDepartment, byDoctor };
  },

  async labOrders(r: Range) {
    const match = { ...visitsIn(r), status: { $ne: 'cancelled' } };
    const [totals, topTests] = await Promise.all([
      LabOrderModel.aggregate<{ count: number; billed: number }>([
        { $match: match },
        { $group: { _id: null, count: { $sum: 1 }, billed: { $sum: '$total' } } },
      ]).exec(),
      LabOrderModel.aggregate<{ _id: string; orders: number; amount: number }>([
        { $match: match },
        { $unwind: '$items' },
        { $match: { 'items.cancelledAt': { $exists: false } } },
        { $group: { _id: '$items.name', orders: { $sum: 1 }, amount: { $sum: '$items.price' } } },
        { $sort: { orders: -1, amount: -1, _id: 1 } },
        { $limit: 10 },
      ]).exec(),
    ]);
    return { count: totals[0]?.count ?? 0, billed: totals[0]?.billed ?? 0, topTests };
  },

  newPatients(r: Range) {
    return UserModel.countDocuments({
      role: 'patient',
      createdAt: { $gte: r.start, $lt: r.end },
      deletedAt: { $exists: false },
    }).exec();
  },

  // ── Rows for CSV exports (capped; see EXPORT_ROW_LIMIT) ──────────────────

  appointments(r: Range, limit: number) {
    return AppointmentModel.find(visitsIn(r))
      .sort({ startsAt: 1 })
      .limit(limit)
      .populate([
        { path: 'patientId', select: 'name email phone' },
        { path: 'doctorId', select: 'name' },
        { path: 'departmentId', select: 'name' },
        { path: 'branchId', select: 'name' },
      ])
      .lean()
      .exec();
  },

  payments(r: Range, limit: number) {
    return PaymentModel.find({
      paidAt: { $gte: r.start, $lt: r.end },
      ...branch(r),
      status: { $in: ['paid', 'refund_due'] },
    })
      .sort({ paidAt: 1 })
      .limit(limit)
      .populate([
        { path: 'patientId', select: 'name email' },
        { path: 'branchId', select: 'name' },
        { path: 'recordedBy', select: 'name' },
      ])
      .lean()
      .exec();
  },

  labOrderRows(r: Range, limit: number) {
    return LabOrderModel.find(visitsIn(r))
      .sort({ date: 1, createdAt: 1 })
      .limit(limit)
      .populate([
        { path: 'patientId', select: 'name email' },
        { path: 'branchId', select: 'name' },
      ])
      .lean()
      .exec();
  },

  /**
   * Memberships sold in the range: each payment for one (online or at the counter), with the
   * membership it bought. Memberships are hospital-wide, so the branch filter doesn't apply.
   */
  async membershipSales(r: Range, limit: number) {
    const payments = await PaymentModel.find({
      purpose: 'membership',
      paidAt: { $gte: r.start, $lt: r.end },
      status: { $in: ['paid', 'refund_due'] },
    })
      .sort({ paidAt: 1 })
      .limit(limit)
      .populate([
        { path: 'patientId', select: 'name email phone' },
        { path: 'recordedBy', select: 'name' },
      ])
      .lean()
      .exec();
    const memberships = await MembershipModel.find({ _id: { $in: payments.map((p) => p.referenceId) } })
      .lean()
      .exec();
    const byId = new Map(memberships.map((m) => [m._id.toString(), m]));
    return payments.map((payment) => ({ payment, membership: byId.get(payment.referenceId.toString()) }));
  },

  patients(r: Range, limit: number) {
    return UserModel.find({
      role: 'patient',
      createdAt: { $gte: r.start, $lt: r.end },
      deletedAt: { $exists: false },
    })
      .sort({ createdAt: 1 })
      .limit(limit)
      .lean()
      .exec();
  },
};
