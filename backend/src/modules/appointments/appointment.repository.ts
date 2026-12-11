import { Types } from 'mongoose';

import { crudRepository } from '../../infra/crud-repository.js';
import {
  AppointmentModel,
  HOLD_EXPIRED_REASON,
  type Appointment,
  type AppointmentStatus,
} from './appointment.model.js';

const populate = [
  { path: 'patientId', select: 'name email phone' },
  { path: 'doctorId', select: 'name' },
  { path: 'branchId', select: 'name' },
  { path: 'departmentId', select: 'name' },
];

export const appointmentRepository = {
  ...crudRepository(AppointmentModel, { populate, sort: { startsAt: 1 } }),

  /** Slots held on a date. A video booking's payment hold stops counting once it runs out. */
  async takenSlots(doctorId: string, date: string, now = new Date()): Promise<Set<number>> {
    const rows = await AppointmentModel.find(
      {
        doctorId,
        date,
        holdsSlot: true,
        $or: [{ status: { $ne: 'pending_payment' } }, { holdExpiresAt: { $gt: now } }],
      },
      { startsAt: 1 },
    )
      .lean()
      .exec();
    return new Set(rows.map((r) => r.startsAt.getTime()));
  },

  async markPaid(id: string) {
    await AppointmentModel.updateOne({ _id: id, paymentStatus: 'unpaid' }, { paymentStatus: 'paid' }).exec();
  },

  /**
   * Releases video payment holds that ran out (all of them, or one slot's, or one booking's):
   * cancelled, no longer holding the slot. Returns how many were released.
   */
  async releaseExpiredHolds(filter: { doctorId?: string; startsAt?: Date; _id?: string }, now = new Date()) {
    const res = await AppointmentModel.updateMany(
      { ...filter, status: 'pending_payment', holdExpiresAt: { $lte: now } },
      { $set: { status: 'cancelled', holdsSlot: false, cancelReason: HOLD_EXPIRED_REASON } },
    ).exec();
    return res.modifiedCount;
  },

  /** Conditional update of a video booking: only if it is still in one of `from` (no lost updates). */
  transition(id: string, from: AppointmentStatus[], update: Record<string, unknown>) {
    return AppointmentModel.findOneAndUpdate({ _id: id, status: { $in: from } }, update, {
      returnDocument: 'after',
    })
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /** Moves a video booking to another slot, only if it is still at `fromStartsAt` in one of `from`. */
  moveVideoSlot(
    id: string,
    fromStartsAt: Date,
    from: AppointmentStatus[],
    to: { date: string; startsAt: Date; endsAt: Date; token: number; originalStartsAt?: Date },
    countReschedule: boolean,
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, mode: 'video', status: { $in: from }, startsAt: fromStartsAt },
      {
        $set: { ...to, status: 'booked', holdsSlot: true },
        ...(countReschedule && { $inc: { rescheduleCount: 1 } }),
      },
      { returnDocument: 'after' },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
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

  /**
   * Late check-in: a booking whose day has passed (but is still valid) joins the queue of the
   * day the patient arrived, in arrival order. It no longer holds a bookable slot; the slot it
   * missed is kept in missedSlotAt. Only if it is still booked at `fromStartsAt` (no lost updates).
   */
  checkInLate(
    id: string,
    fromStartsAt: Date,
    to: { date: string; startsAt: Date; endsAt: Date; token: number },
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'booked', startsAt: fromStartsAt },
      { $set: { ...to, status: 'checked_in', holdsSlot: false, missedSlotAt: fromStartsAt } },
      { new: true },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /** Booked visits whose slot ended before `endedBefore`, dated `fromDate` or later, not yet called about. */
  missed({ fromDate, endedBefore, branchId }: { fromDate: string; endedBefore: Date; branchId?: string }) {
    return AppointmentModel.find({
      status: 'booked',
      mode: { $ne: 'video' }, // video consultations are run online, not by the front desk
      date: { $gte: fromDate },
      endsAt: { $lt: endedBefore },
      followedUpAt: { $exists: false },
      ...(branchId && { branchId }),
    })
      .sort({ startsAt: 1 })
      .limit(200)
      .populate(populate)
      .lean<Appointment[]>()
      .exec();
  },

  /** Records that the front desk called the patient about a missed booking. */
  markFollowedUp(id: string) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'booked' },
      { $set: { followedUpAt: new Date() } },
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
    return AppointmentModel.find({
      doctorId,
      date,
      status: { $nin: ['cancelled', 'pending_payment'] },
      mode: { $ne: 'video' }, // the clinic queue only
    })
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
      {
        $match: { date, mode: { $ne: 'video' }, ...(branchId && { branchId: new Types.ObjectId(branchId) }) },
      },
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
