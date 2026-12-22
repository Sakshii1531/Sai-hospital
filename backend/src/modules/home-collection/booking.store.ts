import { randomBytes } from 'node:crypto';

import type { Types, UpdateQuery } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { settingsService } from '../settings/index.js';
import { activityService } from './activity.service.js';
import {
  HomeCollectionBookingModel,
  type BookingItem,
  type BookingStatus,
  type HomeCollectionBooking,
} from './booking.model.js';
import { toBookingDto, type BookingView } from './dto.js';
import { CollectionReportModel, type CollectionReport } from './report.model.js';
import { SampleModel, type Sample } from './sample.model.js';
import { homeCollectionSettingsService } from './settings.service.js';
import { slotService } from './slot.service.js';
import { TechnicianModel, type Technician } from './technician.model.js';

export const BOOKING_POPULATE = [
  { path: 'patientId', select: 'name email phone' },
  { path: 'branchId', select: 'name' },
  { path: 'technicianId', select: 'name phone employeeCode userId' },
];

const randomCode = (bytes: number) => randomBytes(bytes).toString('hex').toUpperCase();

/** HC-261209-7KQ2XA */
export const newBookingNo = (today: string) => `HC-${today.slice(2).replaceAll('-', '')}-${randomCode(3)}`;

/** HS-7KQ2XA9F: printed on the tube. */
export const newSampleCode = () => `HS-${randomCode(4)}`;

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending_payment: 'awaiting payment',
  confirmed: 'confirmed',
  approved: 'approved',
  assigned: 'assigned to a technician',
  on_the_way: 'on the way',
  reached: 'at the address',
  collected: 'collected',
  partially_collected: 'partly collected',
  collection_failed: 'not collected',
  at_lab: 'at the laboratory',
  processing: 'being processed',
  recollection_required: 'waiting for a new sample',
  partial_report: 'partly reported',
  completed: 'completed',
  reschedule_required: 'waiting for a new time',
  moved_to_lab: 'moved to a hospital lab visit',
  cancelled: 'cancelled',
  rejected: 'declined',
  expired: 'expired',
};

/** Finished one way or another: nothing more happens. */
export const CLOSED_STATUSES: BookingStatus[] = [
  'completed',
  'moved_to_lab',
  'cancelled',
  'rejected',
  'expired',
];

/** Samples are at (or on the way to) the lab. */
export const LAB_PHASE: BookingStatus[] = [
  'collected',
  'partially_collected',
  'at_lab',
  'processing',
  'recollection_required',
  'partial_report',
  'completed',
];

export const oid = (id: string) => id as unknown as Types.ObjectId;
const refId = (r: unknown) =>
  typeof r === 'object' && r !== null && '_id' in r ? String((r as { _id: unknown })._id) : String(r);

export async function loadBooking(id: string) {
  const booking = await HomeCollectionBookingModel.findById(id)
    .populate(BOOKING_POPULATE)
    .lean<HomeCollectionBooking>()
    .exec();
  if (!booking) throw AppError.notFound('Booking not found');
  return booking;
}

/**
 * Loads a booking for someone, or 404 when it's none of their business: patients see their own,
 * admins all. Returns the view to render.
 */
export async function loadFor(
  id: string,
  actor: AuthUser,
): Promise<{ booking: HomeCollectionBooking; view: BookingView }> {
  const booking = await loadBooking(id);
  if (actor.role === 'admin') return { booking, view: 'admin' };
  if (actor.role === 'patient' && refId(booking.patientId) === actor.id) return { booking, view: 'patient' };
  throw AppError.notFound('Booking not found');
}

export async function samplesFor(bookingIds: Types.ObjectId[]) {
  const samples = await SampleModel.find({ bookingId: { $in: bookingIds } })
    .sort({ createdAt: 1, _id: 1 })
    .lean<Sample[]>()
    .exec();
  const byBooking = new Map<string, Sample[]>();
  for (const s of samples)
    byBooking.set(s.bookingId.toString(), [...(byBooking.get(s.bookingId.toString()) ?? []), s]);
  return byBooking;
}

export async function reportsFor(bookingIds: Types.ObjectId[]) {
  const reports = await CollectionReportModel.find({ bookingId: { $in: bookingIds } })
    .populate([
      { path: 'uploadedBy', select: 'name' },
      { path: 'approvedBy', select: 'name' },
    ])
    .sort({ uploadedAt: 1 })
    .lean<CollectionReport[]>()
    .exec();
  const byBooking = new Map<string, CollectionReport[]>();
  for (const r of reports)
    byBooking.set(r.bookingId.toString(), [...(byBooking.get(r.bookingId.toString()) ?? []), r]);
  return byBooking;
}

/** One booking as a DTO, with its samples, reports and (optionally) timeline. */
export async function bookingDto(b: HomeCollectionBooking, view: BookingView, { timeline = false } = {}) {
  const [settings, samples, reports, activity, lab] = await Promise.all([
    homeCollectionSettingsService.get(),
    samplesFor([b._id]),
    reportsFor([b._id]),
    timeline ? activityService.forBooking(b._id.toString(), { patientView: view === 'patient' }) : undefined,
    settingsService.labRules(),
  ]);
  return toBookingDto(b, {
    view,
    settings,
    labValidityDays: lab.validityDays,
    samples: samples.get(b._id.toString()) ?? [],
    reports: reports.get(b._id.toString()) ?? [],
    ...(activity && { timeline: activity }),
  });
}

/** Many bookings as DTOs, loading their samples and reports in two queries. */
export async function bookingDtos(items: HomeCollectionBooking[], view: BookingView) {
  const ids = items.map((b) => b._id);
  const [settings, samples, reports, lab] = await Promise.all([
    homeCollectionSettingsService.get(),
    samplesFor(ids),
    reportsFor(ids),
    settingsService.labRules(),
  ]);
  return items.map((b) =>
    toBookingDto(b, {
      view,
      settings,
      labValidityDays: lab.validityDays,
      samples: samples.get(b._id.toString()) ?? [],
      reports: reports.get(b._id.toString()) ?? [],
    }),
  );
}

/**
 * Changes a booking only if it is still in one of the expected statuses. Two people acting at
 * once (an admin cancelling while the technician collects) can't both win: the second gets a
 * 409 and sees the current state after a refresh.
 */
export async function transition(
  id: string | Types.ObjectId,
  from: BookingStatus[],
  update: UpdateQuery<HomeCollectionBooking>,
  extraFilter: Record<string, unknown> = {},
) {
  try {
    const updated = await HomeCollectionBookingModel.findOneAndUpdate(
      { _id: id, status: { $in: from }, ...extraFilter },
      update,
      { returnDocument: 'after', runValidators: true },
    )
      .populate(BOOKING_POPULATE)
      .lean<HomeCollectionBooking>()
      .exec();
    if (updated) return updated;
  } catch (err) {
    if (isDuplicateKeyError(err)) throw AppError.conflict('That time is already taken');
    throw err;
  }
  const current = await HomeCollectionBookingModel.findById(id).lean<HomeCollectionBooking>().exec();
  if (!current) throw AppError.notFound('Booking not found');
  throw AppError.conflict(
    `This booking is ${STATUS_LABEL[current.status]} now, so that can't be done. Refresh to see the latest.`,
  );
}

/**
 * A package needs a container for each sample type among its tests: one entry per type, under the
 * package (its reports cover the package), named with the tests that sample is for.
 */
function expandPackages(items: Pick<BookingItem, 'testId' | 'name' | 'sampleType' | 'includes'>[]) {
  return items.flatMap((item) => {
    if (!item.includes?.length) return [item];
    const byType = new Map<string, { sampleType: string; names: string[] }>();
    for (const t of item.includes) {
      const type = t.sampleType?.trim() || 'Blood';
      const entry = byType.get(type.toLowerCase()) ?? { sampleType: type, names: [] };
      entry.names.push(t.name);
      byType.set(type.toLowerCase(), entry);
    }
    return [...byType.values()].map(({ sampleType, names }) => ({
      testId: item.testId,
      name: `${item.name} (${names.join(', ')})`,
      sampleType,
    }));
  });
}

/** Groups tests by sample type: tests sharing a type share one container. */
export function sampleGroups(items: Pick<BookingItem, 'testId' | 'name' | 'sampleType' | 'includes'>[]) {
  const groups = new Map<string, { sampleType: string; testIds: Types.ObjectId[]; testNames: string[] }>();
  for (const item of expandPackages(items)) {
    const key = item.sampleType.trim().toLowerCase();
    const group = groups.get(key) ?? { sampleType: item.sampleType.trim(), testIds: [], testNames: [] };
    group.testIds.push(item.testId);
    group.testNames.push(item.name);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export async function createSamples(bookingId: Types.ObjectId, items: BookingItem[]) {
  await SampleModel.insertMany(
    sampleGroups(items).map((g) => ({
      ...g,
      bookingId,
      sampleCode: newSampleCode(),
      status: 'pending_collection',
    })),
  );
}

/**
 * A new container for a sample that has to be taken again. The old one stays as it was (for the
 * record) and points to its replacement.
 */
export async function replaceSample(old: Sample) {
  const created = await SampleModel.create({
    bookingId: old.bookingId,
    sampleCode: newSampleCode(),
    sampleType: old.sampleType,
    testIds: old.testIds,
    testNames: old.testNames,
    status: 'pending_collection',
    attempt: old.attempt + 1,
    replacesId: old._id,
  });
  await SampleModel.updateOne({ _id: old._id }, { replacedById: created._id }).exec();
  return created.toObject();
}

/** Samples still to be collected are void once a booking is called off. */
export const cancelOpenSamples = (bookingId: Types.ObjectId) =>
  SampleModel.updateMany({ bookingId, status: 'pending_collection' }, { status: 'cancelled' }).exec();

/** Gives back the window's place, if the booking held one. */
export async function releaseSlot(
  b: Pick<HomeCollectionBooking, 'holdsSlot' | 'branchId' | 'date' | 'slotStart'>,
) {
  if (b.holdsSlot) await slotService.release(refId(b.branchId), b.date, b.slotStart);
}

/**
 * Online bookings not paid in time give their window back. Runs before anything that reads
 * availability, so no background timer is needed for correctness.
 */
export async function expireHolds(now = new Date()) {
  const stale = await HomeCollectionBookingModel.find({
    status: 'pending_payment',
    holdExpiresAt: { $lt: now },
  })
    .limit(200)
    .lean<HomeCollectionBooking[]>()
    .exec();
  for (const b of stale) {
    const expired = await HomeCollectionBookingModel.findOneAndUpdate(
      { _id: b._id, status: 'pending_payment' },
      {
        status: 'expired',
        holdsSlot: false,
        cancellation: { reason: 'Payment was not completed in time', by: 'system', at: now },
      },
    )
      .lean<HomeCollectionBooking>()
      .exec();
    if (!expired) continue;
    await releaseSlot(expired);
    await cancelOpenSamples(b._id);
    await activityService.log({
      bookingId: b._id,
      action: 'expired',
      fromStatus: 'pending_payment',
      toStatus: 'expired',
      note: 'Payment was not completed in time; the slot was released',
      visibleToPatient: true,
    });
  }
}

/** Technicians who work at the branch, for availability and assignment. */
export const branchTechnicians = (branchId: string) =>
  TechnicianModel.find({ branchId }).lean<Technician[]>().exec();

/**
 * Once samples are with the lab, the booking's status follows them:
 * a sample to (re)collect → recollection_required; every test reported and approved → completed;
 * some → partial_report; any being worked on → processing; else at_lab.
 */
export async function syncLabStatus(bookingId: Types.ObjectId | string, actor?: AuthUser) {
  const booking = await HomeCollectionBookingModel.findById(bookingId).lean<HomeCollectionBooking>().exec();
  if (!booking || !LAB_PHASE.includes(booking.status)) return booking;
  const [samples, reports] = await Promise.all([
    SampleModel.find({ bookingId }).lean<Sample[]>().exec(),
    CollectionReportModel.find({ bookingId, status: 'approved' }).lean<CollectionReport[]>().exec(),
  ]);
  const current = samples.filter((s) => !s.replacedById && s.status !== 'cancelled');
  const approved = new Set(reports.flatMap((r) => r.testIds.map(String)));
  // A sample the lab rejected without asking for another: its tests won't be reported.
  const dropped = new Set(
    current
      .filter((s) => s.status === 'rejected' && !s.rejection?.recollect)
      .flatMap((s) => s.testIds.map(String)),
  );
  const expected = booking.items.map((i) => i.testId.toString()).filter((id) => !dropped.has(id));
  const allApproved = expected.length > 0 && expected.every((id) => approved.has(id));
  const needsSample = current.some(
    (s) =>
      s.status === 'pending_collection' ||
      s.status === 'not_collected' ||
      (s.status === 'rejected' && s.rejection?.recollect),
  );

  let next: BookingStatus;
  if (allApproved) next = 'completed';
  else if (needsSample && booking.status !== 'collected' && booking.status !== 'partially_collected')
    next = 'recollection_required';
  else if (approved.size > 0) next = 'partial_report';
  else if (
    current.some((s) =>
      ['received', 'processing', 'processing_completed', 'report_generated'].includes(s.status),
    )
  )
    next = 'processing';
  else if (booking.status === 'collected' || booking.status === 'partially_collected') return booking;
  else next = 'at_lab';

  if (next === booking.status) return booking;
  const updated = await HomeCollectionBookingModel.findOneAndUpdate(
    { _id: bookingId, status: booking.status },
    { status: next, ...(next === 'completed' && { completedAt: new Date() }) },
    { returnDocument: 'after' },
  )
    .lean<HomeCollectionBooking>()
    .exec();
  if (updated) {
    await activityService.log({
      bookingId,
      action: 'status_changed',
      fromStatus: booking.status,
      toStatus: next,
      ...(actor && { actor }),
      visibleToPatient: ['processing', 'partial_report', 'completed', 'recollection_required'].includes(next),
    });
  }
  return updated ?? booking;
}
