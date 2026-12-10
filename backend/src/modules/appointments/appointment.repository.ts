import { Types } from 'mongoose';

import { crudRepository } from '../../infra/crud-repository.js';
import { AppointmentModel, type Appointment, type AppointmentStatus } from './appointment.model.js';

const populate = [
  { path: 'patientId', select: 'name email phone' },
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

  /**
   * Moves a booking to a new slot, only if it's still booked at `fromStartsAt` (no lost updates).
   * The unique slot index rejects a slot taken meanwhile (E11000, reported as a conflict).
   */
  moveSlot(
    id: string,
    fromStartsAt: Date,
    to: { date: string; startsAt: Date; endsAt: Date; token: number; originalStartsAt?: Date },
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'booked', startsAt: fromStartsAt },
      { $set: to, $inc: { rescheduleCount: 1 } },
      { new: true },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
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
  /** A doctor's visits on a date by time, cancelled ones left out. */
  dayQueue(doctorId: string, date: string) {
    return AppointmentModel.find({ doctorId, date, status: { $ne: 'cancelled' } })
      .sort({ startsAt: 1 })
      .populate(populate)
      .lean<Appointment[]>()
      .exec();
  },

  /** Calls a booked or checked-in patient in to the doctor (checks them in if needed). */
  callIn(id: string) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: { $in: ['booked', 'checked_in'] } },
      { $set: { status: 'checked_in', calledAt: new Date() } },
      { new: true },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /** A patient's visits still to happen: booked or checked in, today or later. */
  openForPatient(patientId: string, today: string) {
    return AppointmentModel.find({
      patientId,
      status: { $in: ['booked', 'checked_in'] },
      date: { $gte: today },
    })
      .lean<Appointment[]>()
      .exec();
  },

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
