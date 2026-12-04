import { Types } from 'mongoose';

import { crudRepository } from '../../infra/crud-repository.js';
import { AppointmentModel, type AppointmentStatus } from './appointment.model.js';

const populate = [
  { path: 'patientId', select: 'name email' },
  { path: 'doctorId', select: 'name' },
  { path: 'branchId', select: 'name' },
  { path: 'departmentId', select: 'name' },
];

export const appointmentRepository = {
  ...crudRepository(AppointmentModel, { populate, sort: { startsAt: 1 } }),

  async takenSlots(doctorId: string, date: string): Promise<Set<number>> {
    const rows = await AppointmentModel.find({ doctorId, date, holdsSlot: true }, { startsAt: 1 })
      .lean()
      .exec();
    return new Set(rows.map((r) => r.startsAt.getTime()));
  },

  async markPaid(id: string) {
    await AppointmentModel.updateOne({ _id: id, paymentStatus: 'unpaid' }, { paymentStatus: 'paid' }).exec();
  },

  countForDoctorOnDate(doctorId: string, date: string) {
    return AppointmentModel.countDocuments({ doctorId, date }).exec();
  },

  async statusCounts(filter: Record<string, unknown>): Promise<Partial<Record<AppointmentStatus, number>>> {
    const rows = await AppointmentModel.aggregate<{ _id: AppointmentStatus; count: number }>([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]).exec();
    return Object.fromEntries(rows.map((r) => [r._id, r.count]));
  },

  /** Per-doctor queue sizes for one day: waiting (booked + checked in) and completed. */
  async doctorQueues(date: string, branchId?: string) {
    const rows = await AppointmentModel.aggregate<{
      _id: Types.ObjectId;
      waiting: number;
      completed: number;
    }>([
      { $match: { date, ...(branchId && { branchId: new Types.ObjectId(branchId) }) } },
      {
        $group: {
          _id: '$doctorId',
          waiting: { $sum: { $cond: [{ $in: ['$status', ['booked', 'checked_in']] }, 1, 0] } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        },
      },
    ]).exec();
    return new Map(rows.map((r) => [r._id.toString(), { waiting: r.waiting, completed: r.completed }]));
  },
};
