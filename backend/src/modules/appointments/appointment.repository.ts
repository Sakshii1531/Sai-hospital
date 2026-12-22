import { Types } from 'mongoose';

import { isDuplicateKeyError } from '../../core/errors.js';
import { crudRepository } from '../../infra/crud-repository.js';
import {
  AppointmentModel,
  TokenCounterModel,
  CLINIC_ONLY,
  HOLD_EXPIRED_REASON,
  type AppointmentMode,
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

  findByIds(ids: string[]) {
    return AppointmentModel.find({ _id: { $in: ids } })
      .populate(populate)
      .lean<Appointment[]>()
      .exec();
  },

  /**
   * A doctor's held home visits on a date, with their travel time: the clinic can't book the
   * doctor while they are away, and home visits keep apart by the travel time.
   */
  homeVisitBlocks(doctorId: string, date: string, now = new Date()) {
    return AppointmentModel.find(
      {
        doctorId,
        date,
        mode: 'home_visit',
        holdsSlot: true,
        $or: [{ status: { $ne: 'pending_payment' } }, { holdExpiresAt: { $gt: now } }],
      },
      { startsAt: 1, endsAt: 1, travelMinutes: 1 },
    )
      .lean<Pick<Appointment, '_id' | 'startsAt' | 'endsAt' | 'travelMinutes'>[]>()
      .exec();
  },

  /** Every slot held on a date, with its end: home visits are placed around all of them. */
  heldRanges(doctorId: string, date: string, now = new Date()) {
    return AppointmentModel.find(
      {
        doctorId,
        date,
        holdsSlot: true,
        $or: [{ status: { $ne: 'pending_payment' } }, { holdExpiresAt: { $gt: now } }],
      },
      { startsAt: 1, endsAt: 1, travelMinutes: 1, mode: 1 },
    )
      .lean<Pick<Appointment, '_id' | 'startsAt' | 'endsAt' | 'travelMinutes' | 'mode'>[]>()
      .exec();
  },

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

  /** Puts a booked visit (or one waiting for its payment) under a combined booking, if it isn't under one yet. */
  /** `anyMode`: a video consultation or home visit may join too (paired with tests, not at the desk). */
  async join(id: string, combinedBookingId: Types.ObjectId, anyMode = false) {
    const res = await AppointmentModel.updateOne(
      {
        _id: id,
        status: { $in: ['booked', 'pending_payment'] },
        ...(!anyMode && { mode: CLINIC_ONLY }),
        combinedBookingId: { $exists: false },
      },
      { $set: { combinedBookingId } },
    ).exec();
    return res.modifiedCount > 0;
  },
  async leave(id: string, combinedBookingId: Types.ObjectId) {
    await AppointmentModel.updateOne(
      { _id: id, combinedBookingId },
      { $unset: { combinedBookingId: 1 } },
    ).exec();
  },

  async markRefunded(id: string) {
    await AppointmentModel.updateOne(
      { _id: id, paymentStatus: 'paid' },
      { paymentStatus: 'refunded' },
    ).exec();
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

  /**
   * Releases hospital visits booked in the app whose wait for the online payment ran out:
   * cancelled, no longer holding the slot. Video consultations are released by their own module.
   */
  async releaseExpiredVisitHolds(scope: Record<string, unknown>, now = new Date()) {
    const res = await AppointmentModel.updateMany(
      { ...scope, status: 'pending_payment', mode: CLINIC_ONLY, holdExpiresAt: { $lte: now } },
      { $set: { status: 'cancelled', holdsSlot: false, cancelReason: HOLD_EXPIRED_REASON } },
    ).exec();
    return res.modifiedCount;
  },

  /** Ends a payment hold no later than `until` (never later than it would have ended anyway). */
  async shortenHold(id: string, until: Date) {
    await AppointmentModel.updateOne(
      { _id: id, status: 'pending_payment' },
      { $min: { holdExpiresAt: until } },
    ).exec();
  },

  async forgetIntake(patientId: string) {
    await AppointmentModel.updateMany(
      { patientId, intake: { $exists: true } },
      { $unset: { intake: 1 } },
    ).exec();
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

  /**
   * Moves a video consultation or home visit to another slot, only if it is still at
   * `fromStartsAt` in one of `from`. It is booked again (a missed home visit no longer is).
   */
  moveModeSlot(
    id: string,
    mode: AppointmentMode,
    fromStartsAt: Date,
    from: AppointmentStatus[],
    to: { date: string; startsAt: Date; endsAt: Date; token: number; originalStartsAt?: Date },
    countReschedule: boolean,
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, mode, status: { $in: from }, startsAt: fromStartsAt },
      {
        $set: { ...to, status: 'booked', holdsSlot: true },
        $unset: { missedAt: 1 },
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
    { clearValidity = false }: { clearValidity?: boolean } = {},
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'booked', startsAt: fromStartsAt },
      { $set: to, $inc: { rescheduleCount: 1 }, ...(clearValidity && { $unset: { validUntil: 1 } }) },
      { new: true },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /**
   * Late check-in: a missed booking that is still valid joins the queue of the day the patient
   * arrived, in arrival order, like a walk-in. It no longer holds a bookable slot; the slot it
   * missed is kept in missedSlotAt. Only if it is still at `fromStartsAt` (no lost updates).
   */
  checkInLate(
    id: string,
    fromStartsAt: Date,
    to: { date: string; startsAt: Date; endsAt: Date; token: number },
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: { $in: ['booked', 'missed'] }, startsAt: fromStartsAt },
      { $set: { ...to, status: 'checked_in', holdsSlot: false, missedSlotAt: fromStartsAt } },
      { new: true },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /** Missed visits still valid on `today`, not yet called about. */
  missed({ today, branchId }: { today: string; branchId?: string }) {
    return AppointmentModel.find({
      status: 'missed',
      mode: CLINIC_ONLY, // video consultations and home visits are not the front desk's
      validUntil: { $gte: today },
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
      { _id: id, status: { $in: ['booked', 'missed'] } },
      { $set: { followedUpAt: new Date() } },
      { new: true },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /** Hospital visits still booked whose time was `cutoff` or earlier: nobody checked in for them. */
  dueToMiss(scope: Record<string, unknown>, cutoff: Date) {
    return AppointmentModel.find(
      { ...scope, status: 'booked', mode: CLINIC_ONLY, startsAt: { $lte: cutoff } },
      { startsAt: 1, date: 1, validUntil: 1 },
    )
      .sort({ startsAt: 1 })
      .limit(500)
      .lean<Pick<Appointment, '_id' | 'startsAt' | 'date' | 'validUntil'>[]>()
      .exec();
  },

  /**
   * Missed: lets go of the slot (nothing else moves). Only if still booked at `fromStartsAt`, so a
   * check-in or a new time at that moment wins.
   */
  markMissed(
    id: string,
    fromStartsAt: Date,
    { missedAt, validUntil }: { missedAt: Date; validUntil: string },
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'booked', mode: CLINIC_ONLY, startsAt: fromStartsAt },
      { $set: { status: 'missed', holdsSlot: false, missedAt, validUntil } },
      { returnDocument: 'after' },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /** Missed visits whose last valid day is before `today`: expired. Returns how many. */
  async expireMissed(scope: Record<string, unknown>, today: string) {
    const res = await AppointmentModel.updateMany(
      { ...scope, status: 'missed', validUntil: { $lt: today } },
      { $set: { status: 'expired' } },
    ).exec();
    return res.modifiedCount;
  },

  /**
   * A missed visit gets a new slot: booked again, holding it. validUntil stays, so a booking
   * can't be stretched by missing it again. Only if still missed at `fromStartsAt`.
   */
  rebookMissed(
    id: string,
    fromStartsAt: Date,
    to: { date: string; startsAt: Date; endsAt: Date; token: number; originalStartsAt?: Date },
    { clearValidity = false }: { clearValidity?: boolean } = {},
  ) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'missed', startsAt: fromStartsAt },
      {
        $set: { ...to, status: 'booked', holdsSlot: true },
        $unset: { missedAt: 1, followedUpAt: 1, ...(clearValidity && { validUntil: 1 }) },
      },
      { returnDocument: 'after' },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /**
   * Claims the "booked" message for a hospital visit: the visit, if it is booked and nobody was
   * told yet (null otherwise), so a repeated payment confirmation never sends it twice.
   */
  claimConfirmation(id: string, now = new Date()) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'booked', mode: CLINIC_ONLY, confirmationSentAt: { $exists: false } },
      { $set: { confirmationSentAt: now } },
      { returnDocument: 'after' },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /**
   * Booked hospital visits starting within (now, until] with no reminder yet, booked at least
   * `minLeadMs` before their time (someone who booked an hour ahead needs no reminder).
   */
  dueForReminder(now: Date, until: Date, minLeadMs: number) {
    return AppointmentModel.find(
      {
        mode: CLINIC_ONLY,
        status: 'booked',
        reminderSentAt: { $exists: false },
        startsAt: { $gt: now, $lte: until },
        $expr: { $gte: [{ $subtract: ['$startsAt', '$createdAt'] }, minLeadMs] },
      },
      { _id: 1 },
    )
      .limit(500)
      .lean<Pick<Appointment, '_id'>[]>()
      .exec();
  },

  /** Claims one visit's reminder: the visit if it is still due (null if someone else took it). */
  claimReminder(id: Types.ObjectId, now = new Date()) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'booked', reminderSentAt: { $exists: false }, startsAt: { $gt: now } },
      { $set: { reminderSentAt: now } },
      { returnDocument: 'after' },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  /**
   * After a visit moved: a fresh reminder for the new time, unless it is too soon for one (the
   * "rescheduled" message just told them).
   */
  async resetReminder(id: string, startsAt: Date, minLeadMs: number, now = new Date()) {
    await AppointmentModel.updateOne(
      { _id: id },
      startsAt.getTime() - now.getTime() < minLeadMs
        ? { $set: { reminderSentAt: now } }
        : { $unset: { reminderSentAt: 1 } },
    ).exec();
  },

  /** The highest token given for a doctor's day (0 if none): a visit moved away doesn't free a number in use. */
  async lastToken(doctorId: string, date: string) {
    const last = await AppointmentModel.findOne({ doctorId, date }, { token: 1 })
      .sort({ token: -1 })
      .lean()
      .exec();
    return last?.token ?? 0;
  },

  /**
   * The next queue token for a doctor's day. Counted up in one atomic step, so bookings made at
   * the same moment never share a number. A booking that then fails leaves a gap, which is harmless.
   */
  async nextToken(doctorId: string, date: string) {
    const _id = `${doctorId}:${date}`;
    const bump = () =>
      TokenCounterModel.findOneAndUpdate({ _id }, { $inc: { seq: 1 } }, { returnDocument: 'after' })
        .lean()
        .exec();
    const counted = await bump();
    if (counted) return counted.seq;
    // First token of the day: the counter starts after any token already given (visits booked
    // before the counter existed, or moved here). Of two first bookings at once, one creates it.
    try {
      await TokenCounterModel.create({ _id, seq: await this.lastToken(doctorId, date) });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
    const started = await bump();
    if (!started) throw new Error(`Token counter ${_id} is missing`);
    return started.seq;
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
      mode: CLINIC_ONLY, // the clinic queue only
    })
      .sort({ startsAt: 1 })
      .populate(populate)
      .lean<Appointment[]>()
      .exec();
  },

  /**
   * One branch's hospital visits of a date, earlier ones that can still be checked in, and those
   * that expired in the last week (so the reception, looking one up, is told why it can't).
   */
  deskDay(branchId: string, date: string, from: string, expiredSince: string) {
    return AppointmentModel.find({
      branchId,
      mode: CLINIC_ONLY,
      $or: [
        { date, status: { $ne: 'pending_payment' } },
        { date: { $lt: date }, status: 'missed', validUntil: { $gte: date } },
        { date: { $gte: from, $lt: date }, status: 'booked' },
        { status: 'expired', validUntil: { $gte: expiredSince } },
      ],
    })
      .sort({ startsAt: 1 })
      .populate(populate)
      .lean<Appointment[]>()
      .exec();
  },

  /** Booked visits of later days that belong to a combined booking, whose lab tests may come first. */
  combinedAfter(branchId: string, date: string) {
    return AppointmentModel.find({
      branchId,
      status: 'booked',
      date: { $gt: date },
      combinedBookingId: { $exists: true },
    })
      .sort({ startsAt: 1 })
      .limit(1000)
      .populate(populate)
      .lean<Appointment[]>()
      .exec();
  },

  /** Whether this person already has an unfinished hospital visit with the doctor on a date. */
  async openOn(
    date: string,
    { patientId, doctorId, familyMemberId }: { patientId: string; doctorId: string; familyMemberId?: string },
  ) {
    const found = await AppointmentModel.exists({
      patientId,
      doctorId,
      date,
      mode: CLINIC_ONLY,
      'forPerson.memberId': familyMemberId ?? { $exists: false },
      status: { $in: ['booked', 'checked_in'] },
    });
    return found !== null;
  },

  undoCheckIn(id: string) {
    return AppointmentModel.findOneAndUpdate(
      {
        _id: id,
        status: 'checked_in',
        mode: CLINIC_ONLY,
        calledAt: { $exists: false },
        missedSlotAt: { $exists: false },
      },
      { $set: { status: 'booked' } },
      { returnDocument: 'after' },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  completedBefore(
    before: Date,
    { patientId, familyMemberId, exceptId }: { patientId: string; familyMemberId?: string; exceptId: string },
  ) {
    return AppointmentModel.find({
      _id: { $ne: exceptId },
      patientId,
      'forPerson.memberId': familyMemberId ?? { $exists: false },
      status: 'completed',
      startsAt: { $lt: before },
    })
      .sort({ startsAt: -1 })
      .limit(50)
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

  /** Back to "with the doctor": only if it was marked done after `since`. */
  reopen(id: string, since: Date) {
    return AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'completed', mode: CLINIC_ONLY, completedAt: { $gte: since } },
      { $set: { status: 'checked_in' }, $unset: { completedAt: 1 } },
      { returnDocument: 'after' },
    )
      .populate(populate)
      .lean<Appointment>()
      .exec();
  },

  async setPrescribed(id: string, followUpDate?: string) {
    await AppointmentModel.updateOne(
      { _id: id },
      {
        $set: { hasPrescription: true, ...(followUpDate && { followUpDate }) },
        ...(!followUpDate && { $unset: { followUpDate: 1 } }),
      },
    ).exec();
  },

  /**
   * The latest completed visit since `since` that entitles this person to a follow-up with the same
   * doctor: one was advised, none was booked yet (a cancelled one doesn't count), and it was not a
   * follow-up itself.
   */
  async followUpSource({
    patientId,
    doctorId,
    familyMemberId,
    since,
  }: {
    patientId: string;
    doctorId: string;
    familyMemberId?: string;
    since: string;
  }) {
    const visits = await AppointmentModel.find({
      patientId,
      doctorId,
      'forPerson.memberId': familyMemberId ?? { $exists: false },
      status: 'completed',
      date: { $gte: since },
      followUpDate: { $exists: true },
      followUpOf: { $exists: false },
    })
      .sort({ startsAt: -1 })
      .lean<Appointment[]>()
      .exec();
    if (!visits.length) return null;
    const used = await AppointmentModel.distinct('followUpOf', {
      followUpOf: { $in: visits.map((v) => v._id) },
      status: { $ne: 'cancelled' },
    }).exec();
    const taken = new Set(used.map(String));
    return visits.find((v) => !taken.has(v._id.toString())) ?? null;
  },

  /** Each rated doctor's average stars and number of ratings. */
  ratingSummary() {
    return AppointmentModel.aggregate<{ _id: Types.ObjectId; average: number; count: number }>([
      { $match: { 'feedback.rating': { $exists: true } } },
      { $group: { _id: '$doctorId', average: { $avg: '$feedback.rating' }, count: { $sum: 1 } } },
    ]).exec();
  },

  /** A doctor's ratings, newest first. */
  ratingsOf(doctorId: string, limit: number) {
    return AppointmentModel.find({ doctorId, 'feedback.rating': { $exists: true } })
      .sort({ 'feedback.at': -1 })
      .limit(limit)
      .populate(populate)
      .lean<Appointment[]>()
      .exec();
  },

  /** False when the visit was rated already. */
  async setFeedback(id: string, feedback: NonNullable<Appointment['feedback']>) {
    const res = await AppointmentModel.updateOne(
      { _id: id, status: 'completed', feedback: { $exists: false } },
      { $set: { feedback } },
    ).exec();
    return res.modifiedCount > 0;
  },

  /** Sets (or replaces) a completed visit's rating: the patient's review of it, kept in step. */
  async writeFeedback(id: string, feedback: NonNullable<Appointment['feedback']>) {
    await AppointmentModel.updateOne({ _id: id, status: 'completed' }, { $set: { feedback } }).exec();
  },

  async setCompletionNotified(id: string) {
    await AppointmentModel.updateOne({ _id: id }, { $set: { completionNotifiedAt: new Date() } }).exec();
  },

  /**
   * A patient's visits still to happen: booked, waiting for its online payment, or checked in today
   * or later, or missed and still valid.
   */
  openForPatient(patientId: string, today: string) {
    return AppointmentModel.find({
      patientId,
      $or: [
        { status: { $in: ['booked', 'pending_payment', 'checked_in'] }, date: { $gte: today } },
        { status: 'missed', validUntil: { $gte: today } },
      ],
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
        $match: { date, mode: CLINIC_ONLY, ...(branchId && { branchId: new Types.ObjectId(branchId) }) },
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

  /** Bookings that took a membership benefit (unpaid holds and cancelled ones left out). */
  async membershipUsage(membershipId: Types.ObjectId) {
    const [row] = await AppointmentModel.aggregate<{ count: number; saved: number }>([
      { $match: { membershipId, status: { $nin: ['pending_payment', 'cancelled'] } } },
      { $group: { _id: null, count: { $sum: 1 }, saved: { $sum: '$discount' } } },
    ]).exec();
    return { count: row?.count ?? 0, saved: row?.saved ?? 0 };
  },
};
