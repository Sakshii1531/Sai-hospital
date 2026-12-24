import { randomBytes, randomInt } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { logger } from '../../core/logger.js';
import { live } from '../../infra/live.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import {
  addHospitalDays,
  formatHospitalDate,
  hospitalDateTime,
  hospitalTimeOf,
  hospitalToday,
} from '../../core/time/hospital-time.js';
import {
  appointmentService,
  HOLD_EXPIRED_REASON,
  onVisitCompleted,
  type Appointment,
  type HomeSlotRules,
} from '../appointments/index.js';
import { branchService } from '../branches/index.js';
import { doctorService } from '../doctors/index.js';
import { familyService, toForMemberDto } from '../family/index.js';
import { homeCollectionService, patientAddressService } from '../home-collection/index.js';
import { inboxService, notifyStaff } from '../inbox/index.js';
import { PRESCRIPTION_EDIT_HOURS } from '../teleconsult/index.js';
import { paymentService, prepayHoldUntil, registerPayable, retryHoldUntil } from '../payments/index.js';
import { userService } from '../users/index.js';
import {
  CLOSED_STATUSES,
  HomeVisitModel,
  type Actor,
  type FeeReason,
  type HomeVisit,
  type HomeVisitStatus,
  type MissedBy,
} from './home-visit.model.js';
import {
  coverage,
  expiryFee,
  FEE_REASON_TEXT,
  homeVisitFee,
  patientTerms,
  type Cover,
  type HomeVisitRules,
} from './home-visit.policy.js';
import { homeVisitSettingsService } from './home-visit.settings.js';
import type {
  BookHomeVisitInput,
  CancelHomeVisitInput,
  ConfirmHomeVisitInput,
  HomeAvailabilityDto,
  HomeAvailabilityQuery,
  HomeQuoteDto,
  HomeQuoteQuery,
  HomeVisitDto,
  HomeVisitServiceabilityDto,
  ListHomeVisitsQuery,
  MissedInput,
  MyHomeVisitsQuery,
  ReachedInput,
  RescheduleHomeVisitInput,
  ServiceabilityQuery,
} from './home-visit.validators.js';

/** Wrong codes allowed at the door before the hospital has to let the doctor in. */
const MAX_CODE_ATTEMPTS = 5;

/** Reminders go out in the daytime only. */
const REMIND_FROM = '08:00';
const REMIND_UNTIL = '20:00';

/** Still to happen or under way, for the patient and the queue. */
const OPEN_STATUSES: HomeVisitStatus[] = ['booked', 'confirmed', 'on_the_way', 'reached', 'missed'];

/** Until when the visit's doctor can still write or change the prescription: the clinic visit's own window. */
const prescriptionOpenUntil = (v: Pick<HomeVisit, 'status' | 'completedAt'>) =>
  v.status === 'completed' && v.completedAt
    ? new Date(v.completedAt.getTime() + PRESCRIPTION_EDIT_HOURS * 3_600_000)
    : undefined;

/** Visits whose doctor is about to leave or is out: the patient can still see the code. */
const CODE_SHOWN: HomeVisitStatus[] = ['booked', 'confirmed', 'on_the_way'];

/** No 0/O or 1/I: it is read out on the phone. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newVisitNo = () => `HV-${[...randomBytes(8)].map((b) => ALPHABET[b % 32]).join('')}`;
const newCode = () => String(randomInt(0, 10_000)).padStart(4, '0');

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const onDay = (date: string) => formatHospitalDate(hospitalDateTime(date, '12:00'));
const when = (v: Pick<HomeVisit, 'startsAt'>) =>
  `${formatHospitalDate(v.startsAt)}, ${hospitalTimeOf(v.startsAt)}`;
const patientLink = (id: string) => `/my-home-visits/${id}`;
const event = (type: string, by: Actor, note?: string) => ({
  at: new Date(),
  type,
  by,
  ...(note && { note }),
});
const slotRules = (r: HomeVisitRules): HomeSlotRules => ({
  visitMinutes: r.visitMinutes,
  travelMinutes: r.travelBufferMinutes,
  noticeMinutes: Math.round(r.minNoticeHours * 60),
});

/** Full years between two "YYYY-MM-DD" dates. */
const ageOn = (dateOfBirth: string, today: string) => {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
};

const fullAddress = (a: HomeVisit['address']) =>
  [a.houseNo, a.street, a.landmark && `near ${a.landmark}`, a.locality, a.city, a.state, a.pincode]
    .filter(Boolean)
    .join(', ');

const mapsUrl = (v: Pick<HomeVisit, 'address' | 'location'>) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    v.location ? `${v.location.latitude},${v.location.longitude}` : fullAddress(v.address),
  )}`;

const load = (filter: Record<string, unknown>) => HomeVisitModel.findOne(filter).lean<HomeVisit>().exec();

async function getVisit(id: string) {
  const v = Types.ObjectId.isValid(id) ? await load({ _id: id }) : null;
  if (!v) throw AppError.notFound('Home visit not found');
  return v;
}

/** The patient's open apps (and the doctor's) refetch the visit at once (see infra/live.ts). */
async function announce(v: Pick<HomeVisit, 'patientId' | 'doctorId'>) {
  const doctor = await doctorService.contact(v.doctorId.toString()).catch(() => null);
  live.publish([v.patientId.toString(), doctor?.userId], [['home-visits'], ['appointments']]);
}

/**
 * Only from one of `from`, so two people acting at once can't undo each other. Null if it moved
 * meanwhile. Every change of a visit's status goes through here, so open apps are told here.
 */
async function transition(
  id: Types.ObjectId | string,
  from: HomeVisitStatus[],
  update: Record<string, unknown>,
) {
  const updated = await HomeVisitModel.findOneAndUpdate({ _id: id, status: { $in: from } }, update, {
    returnDocument: 'after',
  })
    .lean<HomeVisit>()
    .exec();
  if (updated) await announce(updated);
  return updated;
}

const changedMeanwhile = () =>
  AppError.conflict('This home visit was changed meanwhile, please refresh and try again');

/** What was paid for the visit and what went back, over all its payments. */
async function money(id: string) {
  const m = await paymentService.moneyFor('home_visit', id);
  const refunded = m.refunds.filter((r) => r.status !== 'failed').reduce((sum, r) => sum + r.amount, 0);
  return { paid: m.paid, refunded, held: Math.max(m.paid - refunded, 0), invoices: m.invoices };
}

/** Who is looking at a visit, and what they may do with it. */
interface Viewer {
  patient: boolean;
  /** The visit's own doctor (their admin-panel account). */
  own: boolean;
  manage: boolean;
}

async function viewerOf(v: HomeVisit, actor: AuthUser): Promise<Viewer> {
  if (actor.role === 'patient') {
    if (v.patientId.toString() !== actor.id) throw AppError.notFound('Home visit not found');
    return { patient: true, own: false, manage: false };
  }
  const manage = hasPermissions(actor, ['home_visits.manage']);
  const view = manage || hasPermissions(actor, ['home_visits.view']);
  const own = (await doctorService.findByUserId(actor.id))?.id === v.doctorId.toString();
  if (!view && !own) throw AppError.notFound('Home visit not found');
  return { patient: false, own, manage };
}

/** Sends the patient a message about their visit (in the app, and by email/SMS). */
async function tell(v: HomeVisit, type: string, title: string, body: string) {
  await inboxService.notify({
    userId: v.patientId.toString(),
    event: `home_visit.${type}`,
    title,
    body,
    link: patientLink(v._id.toString()),
    refId: v._id.toString(),
    channels: { email: true, sms: true },
  });
}

/** Tells the visit's doctor (their admin-panel account), if they have one. */
async function tellDoctor(v: HomeVisit, type: string, title: string, body: string) {
  const doctor = await doctorService.contact(v.doctorId.toString());
  if (!doctor?.userId) return;
  await inboxService.notify({
    userId: doctor.userId,
    event: `home_visit.${type}`,
    title,
    body,
    link: `/admin/home-visits/${v._id.toString()}`,
    refId: v._id.toString(),
  });
}

/** Staff who run home visits (confirm the doctor's route): what patients did. */
async function tellStaff(v: HomeVisit, type: string, title: string, body: string) {
  await notifyStaff({
    permissions: ['home_visits.manage'],
    branchId: v.branchId,
    event: `staff.home_visit_${type}`,
    title,
    body,
    link: `/admin/home-visits/${v._id.toString()}`,
    refId: v._id.toString(),
  });
}

const whose = (v: HomeVisit) => (v.forPerson ? `${v.forPerson.name}'s home visit` : 'Your home visit');

/** The branches the patient's address is served from, with their names and map points. */
async function coversOf(
  rules: HomeVisitRules,
  where: { pincode: string; location?: { latitude: number; longitude: number } },
) {
  const { items } = await branchService.list({ page: 1, limit: 100, isActive: true });
  return coverage(rules, items, where);
}

function outOfRange(pincode: string) {
  return `We don't make home visits at ${pincode} yet. You can book a hospital visit or an online video consultation instead.`;
}

/** The fee for this doctor at this address: theirs, the area's, or the hospital's default. */
function feeFor(
  doctor: { homeVisitFee?: number; branch: { id: string } },
  covers: Cover[],
  rules: HomeVisitRules,
) {
  const area = covers.find((c) => c.branchId === doctor.branch.id);
  return homeVisitFee(doctor.homeVisitFee, area?.areaFee, rules.defaultFee);
}

/** The address served by the doctor's branch, or why not (another branch serves it; nobody does). */
function assertDoctorCovers(
  doctor: { branch: { id: string; name: string } },
  covers: Cover[],
  pincode: string,
) {
  if (covers.some((c) => c.branchId === doctor.branch.id)) return;
  const other = covers[0];
  if (other)
    throw AppError.badRequest(
      `${doctor.branch.name} doesn't make home visits at your address, but our ${other.branchName} branch does: pick a doctor from ${other.branchName}.`,
    );
  throw AppError.badRequest(outOfRange(pincode));
}

// ─── The visit as the patient, the doctor and the staff see it ─────────────────

async function toDto(
  v: HomeVisit,
  a: Appointment,
  viewer: Viewer,
  ctx: { rules: HomeVisitRules; person?: { dateOfBirth?: string; gender?: string } },
): Promise<HomeVisitDto> {
  const id = v._id.toString();
  const dto = appointmentService.toDto(a);
  const today = hospitalToday();
  const [cash, collection] = await Promise.all([
    money(id),
    v.homeCollectionBookingId
      ? homeCollectionService.linkSummary(v.homeCollectionBookingId.toString())
      : null,
  ]);
  const isToday = v.date === today;
  const staffOrDoctor = viewer.manage || viewer.own;
  const terms = viewer.patient ? patientTerms({ ...v, held: cash.held }, ctx.rules, today) : undefined;
  return {
    id,
    visitNo: v.visitNo,
    appointmentId: v.appointmentId.toString(),
    status: v.status,
    patient: {
      id: dto.patient.id,
      name: dto.forMember?.name ?? dto.patient.name,
      ...(ctx.person?.dateOfBirth && { age: ageOn(ctx.person.dateOfBirth, today) }),
      ...(ctx.person?.gender && { gender: ctx.person.gender }),
    },
    ...(v.forPerson && { forMember: toForMemberDto(v.forPerson) }),
    contactPhone: v.contactPhone,
    doctor: dto.doctor,
    department: dto.department,
    branch: dto.branch,
    date: v.date,
    time: hospitalTimeOf(v.startsAt),
    startsAt: v.startsAt.toISOString(),
    endsAt: dto.endsAt,
    ...(v.status === 'pending_payment' &&
      v.holdExpiresAt && { holdExpiresAt: v.holdExpiresAt.toISOString() }),
    address: {
      label: v.address.label,
      houseNo: v.address.houseNo,
      street: v.address.street,
      locality: v.address.locality,
      city: v.address.city,
      ...(v.address.state && { state: v.address.state }),
      pincode: v.address.pincode,
      ...(v.address.landmark && { landmark: v.address.landmark }),
    },
    fullAddress: fullAddress(v.address),
    ...(v.location && { location: { latitude: v.location.latitude, longitude: v.location.longitude } }),
    mapsUrl: mapsUrl(v),
    symptoms: v.symptoms,
    ...(v.notes && { notes: v.notes }),
    pricing: {
      consultationBase: v.pricing.consultationBase,
      discount: v.pricing.discount,
      consultationFee: v.pricing.consultationFee,
      homeVisitFee: v.pricing.homeVisitFee,
      feeSource: v.pricing.feeSource,
      total: v.pricing.total,
    },
    paymentStatus: v.paymentStatus,
    paid: cash.paid,
    refunded: cash.refunded,
    invoices: cash.invoices.map((i) => ({
      paymentId: i.paymentId,
      ...(i.receiptNo && { receiptNo: i.receiptNo }),
    })),
    // Only the patient ever sees the code: the doctor has to hear it at the door.
    ...(viewer.patient &&
      CODE_SHOWN.includes(v.status) &&
      v.verificationCode && { verificationCode: v.verificationCode }),
    codeVerified: Boolean(v.codeVerifiedAt || v.codeOverride),
    ...(v.routeNote && { routeNote: v.routeNote }),
    ...(v.confirmedAt && { confirmedAt: v.confirmedAt.toISOString() }),
    ...(v.onTheWayAt && { onTheWayAt: v.onTheWayAt.toISOString() }),
    ...(v.reachedAt && { reachedAt: v.reachedAt.toISOString() }),
    ...(v.completedAt && { completedAt: v.completedAt.toISOString() }),
    ...(v.miss && {
      miss: {
        by: v.miss.by,
        reason: v.miss.reason,
        at: v.miss.at.toISOString(),
        validUntil: v.miss.validUntil,
      },
    }),
    ...(v.cancellation && {
      cancellation: {
        by: v.cancellation.by,
        reason: v.cancellation.reason,
        fee: v.cancellation.fee,
        ...(v.cancellation.feeReason && { feeReason: v.cancellation.feeReason }),
        refund: v.cancellation.refund,
        at: v.cancellation.at.toISOString(),
      },
    }),
    rescheduleCount: v.rescheduleCount,
    ...(terms && { terms }),
    ...(!viewer.patient && {
      actions: {
        confirm: viewer.manage && v.status === 'booked',
        onTheWay: staffOrDoctor && v.status === 'confirmed' && isToday,
        reached: staffOrDoctor && (v.status === 'confirmed' || v.status === 'on_the_way') && isToday,
        complete: staffOrDoctor && v.status === 'reached',
        missed: staffOrDoctor && ['booked', 'confirmed', 'on_the_way'].includes(v.status),
        cancel:
          viewer.manage &&
          ['pending_payment', 'booked', 'confirmed', 'on_the_way', 'missed'].includes(v.status),
        reschedule: viewer.manage && ['booked', 'confirmed', 'missed'].includes(v.status),
        // The visit's doctor writes the prescription at the door (reached), or after it is done
        // within the same edit window as a clinic visit.
        prescribe:
          viewer.own && (v.status === 'reached' || (prescriptionOpenUntil(v)?.getTime() ?? 0) > Date.now()),
      },
    }),
    ...(prescriptionOpenUntil(v) && {
      prescriptionEditableUntil: prescriptionOpenUntil(v)!.toISOString(),
    }),
    hasPrescription: dto.hasPrescription ?? false,
    ...(dto.followUpDate && { followUpDate: dto.followUpDate }),
    ...(dto.feedback && { feedback: dto.feedback }),
    ...(collection && {
      homeCollection: {
        id: collection.id,
        bookingNo: collection.bookingNo,
        status: collection.status,
        date: collection.date,
        slotStart: collection.slotStart,
        slotEnd: collection.slotEnd,
      },
    }),
    timeline: v.events.map((e) => ({
      at: e.at.toISOString(),
      type: e.type,
      by: e.by,
      ...(e.note && { note: e.note }),
    })),
    createdAt: v.createdAt.toISOString(),
  };
}

/** The age and gender of the person the visit is for: a family member's own, or the account holder's. */
async function personOf(v: HomeVisit) {
  const memberId = v.forPerson?.memberId.toString();
  if (memberId) return (await familyService.listMine(v.patientId.toString())).find((m) => m.id === memberId);
  return userService.getById(v.patientId.toString()).catch(() => undefined);
}

// ─── Keeping the visit and its appointment in step ───────────────────────────

/**
 * The appointment is marked done (or undone) by the visits module, with the prescription, and may
 * be cancelled from elsewhere (e.g. account deletion): the visit follows.
 */
async function reconcile(v: HomeVisit, a: Appointment): Promise<HomeVisit> {
  if (a.status === 'completed' && v.status === 'reached')
    return (
      (await transition(v._id, ['reached'], {
        $set: { status: 'completed', completedAt: a.completedAt ?? new Date() },
        $push: { events: event('completed', 'doctor') },
      })) ?? v
    );
  if (a.status === 'checked_in' && v.status === 'completed')
    return (
      (await transition(v._id, ['completed'], {
        $set: { status: 'reached' },
        $unset: { completedAt: 1 },
        $push: { events: event('reopened', 'doctor') },
      })) ?? v
    );
  if (a.status === 'cancelled' && !CLOSED_STATUSES.includes(v.status)) {
    const held = v.status === 'pending_payment';
    const reason = held ? HOLD_EXPIRED_REASON : (a.cancelReason ?? 'Cancelled by the hospital');
    const closed = await close(v, { by: 'system', reason, fee: 0 }, [v.status]);
    return closed ?? v;
  }
  return v;
}

/**
 * Calls a visit off: cancelled (or expired), keeping `fee` at most (one fee), and gives back the
 * rest of what was paid. The appointment lets the doctor's time go. Null if it moved meanwhile.
 */
async function close(
  v: HomeVisit,
  { by, reason, fee, feeReason }: { by: Actor; reason: string; fee: number; feeReason?: FeeReason },
  from: HomeVisitStatus[],
  to: 'cancelled' | 'expired' = 'cancelled',
) {
  const id = v._id.toString();
  const { held } = await money(id);
  const kept = Math.min(fee, held);
  const closed = await transition(v._id, from, {
    $set: {
      status: to,
      cancellation: {
        by,
        reason,
        fee: kept,
        ...(kept > 0 && feeReason && { feeReason }),
        refund: held - kept,
        at: new Date(),
      },
    },
    $unset: { holdExpiresAt: 1 },
    $push: { events: event(to, by, reason) },
  });
  if (!closed) return null;
  await appointmentService.transitionMode(
    v.appointmentId.toString(),
    'home_visit',
    ['pending_payment', 'booked', 'checked_in', 'missed'],
    to,
    to === 'cancelled' ? { cancelReason: reason } : {},
  );
  // What is worth more than the fee kept now goes back (see the payable below): the gateway, or by
  // hand. A payment whose confirmation is still on its way (unpaid here) is settled by confirmPaid:
  // it may yet revive the visit, so nothing is sent back before it decides.
  if (held > kept && closed.paymentStatus !== 'unpaid')
    await paymentService.refundExcess('home_visit', id, { label: `Home visit ${v.visitNo}`, reason });
  return closed;
}

/** The visit did not happen: on the patient's side (not home) or the hospital's (the doctor couldn't come). */
async function markMissed(v: HomeVisit, by: MissedBy, reason: string, actor: Actor, rules: HomeVisitRules) {
  const now = new Date();
  const today = hospitalToday(now);
  // Counted from the visit's own day, so a change days ahead never shortens it.
  const validUntil = addHospitalDays(v.date > today ? v.date : today, rules.validityDays);
  const from: HomeVisitStatus[] = ['booked', 'confirmed', 'on_the_way'];
  const updated = await transition(v._id, from, {
    $set: {
      status: 'missed',
      miss: { by, reason, at: now, validUntil },
      // The patient's miss keeps one fee for later (calling off, or not using it); the hospital's waives it.
      ...(by === 'patient' ? { missedFeeOwed: rules.missedVisitFee } : {}),
    },
    ...(by === 'hospital' && { $unset: { missedFeeOwed: 1, remindedAt: 1, lastDayRemindedAt: 1 } }),
    ...(by === 'patient' && { $unset: { remindedAt: 1, lastDayRemindedAt: 1 } }),
    $push: { events: event(by === 'patient' ? 'missed_by_patient' : 'missed_by_hospital', actor, reason) },
  });
  if (!updated) return null;
  await appointmentService.transitionMode(v.appointmentId.toString(), 'home_visit', ['booked'], 'missed', {
    missedAt: now,
    validUntil,
  });
  const { held } = await money(v._id.toString());
  if (by === 'hospital')
    await tell(
      updated,
      'missed',
      'Your home visit has to be moved',
      `${whose(updated)} on ${when(updated)} could not go ahead on our side (${reason}). Pick a new time free of charge until ${onDay(validUntil)}, or cancel for a full refund of ${rupees(held)}, the home-visit fee included.`,
    );
  else {
    const fee = Math.min(rules.missedVisitFee, held);
    await tell(
      updated,
      'missed',
      'We missed you at home',
      `The doctor came for ${whose(updated).toLowerCase()} on ${when(updated)} but could not see the patient (${reason}). Your payment stays as credit: pick a new time until ${onDay(validUntil)} at no extra charge. If you cancel, or don't pick one by then, ${rupees(held - fee)} comes back to you and the missed-visit fee of ${rupees(fee)} is kept.`,
    );
  }
  return updated;
}

/** A missed visit not used by its last valid day: over. One fee at most is kept, the rest goes back. */
async function expire(v: HomeVisit, rules: HomeVisitRules) {
  const { held } = await money(v._id.toString());
  const { fee, feeReason } = expiryFee(v, rules, held);
  const closed = await close(
    v,
    { by: 'system', reason: `Not used by ${onDay(v.miss?.validUntil ?? v.date)}`, fee, feeReason },
    ['missed'],
    'expired',
  );
  if (!closed) return false;
  await tell(
    closed,
    'expired',
    'Home visit closed',
    held > 0
      ? `${whose(closed)} was not given a new time by ${onDay(v.miss?.validUntil ?? v.date)}, so it is closed. ${rupees(held - fee)} is on its way back to you${fee ? ` (the missed-visit fee of ${rupees(fee)} is kept)` : ''}.`
      : `${whose(closed)} was not given a new time by ${onDay(v.miss?.validUntil ?? v.date)}, so it is closed.`,
  );
  return true;
}

/**
 * The time-based rules, for the visits in `scope`: payment holds that ran out let the time go;
 * a visit nobody recorded long after its time is missed on the hospital's side (never charged);
 * missed visits past their last valid day expire. The worker runs it every minute; reads run it for
 * what they show. Conditional updates, so running it twice is safe.
 */
async function settle(scope: Record<string, unknown> = {}, now = new Date()) {
  const rules = await homeVisitSettingsService.rules();
  let released = 0;
  let missed = 0;
  let expired = 0;
  const holds = await HomeVisitModel.find({
    ...scope,
    status: 'pending_payment',
    holdExpiresAt: { $lte: now },
  })
    .limit(200)
    .lean<HomeVisit[]>()
    .exec();
  for (const v of holds) {
    if (await close(v, { by: 'system', reason: HOLD_EXPIRED_REASON, fee: 0 }, ['pending_payment']))
      released++;
  }
  const overdue = new Date(now.getTime() - (rules.visitMinutes + rules.autoMissAfterMinutes) * 60_000);
  const unrecorded = await HomeVisitModel.find({
    ...scope,
    status: { $in: ['booked', 'confirmed', 'on_the_way'] },
    startsAt: { $lte: overdue },
  })
    .limit(200)
    .lean<HomeVisit[]>()
    .exec();
  for (const v of unrecorded) {
    const reason = 'The visit was not recorded as done, so it counts as missed on our side';
    if (await markMissed(v, 'hospital', reason, 'system', rules)) missed++;
  }
  const lapsed = await HomeVisitModel.find({
    ...scope,
    status: 'missed',
    'miss.validUntil': { $lt: hospitalToday(now) },
  })
    .limit(200)
    .lean<HomeVisit[]>()
    .exec();
  for (const v of lapsed) if (await expire(v, rules)) expired++;
  return { released, missed, expired };
}

/**
 * Reminds patients that a missed visit can still be used: the day after it was missed, and on its
 * last valid day, once each, in the daytime.
 */
async function remind(now = new Date()) {
  const time = hospitalTimeOf(now);
  if (time < REMIND_FROM || time >= REMIND_UNTIL) return 0;
  const today = hospitalToday(now);
  let sent = 0;
  const open = await HomeVisitModel.find({ status: 'missed', 'miss.validUntil': { $gte: today } })
    .limit(500)
    .lean<HomeVisit[]>()
    .exec();
  for (const v of open) {
    const lastDay = v.miss!.validUntil === today;
    const missedDay = hospitalToday(v.miss!.at);
    if (lastDay && !v.lastDayRemindedAt) {
      const marked = await HomeVisitModel.updateOne(
        { _id: v._id, status: 'missed', lastDayRemindedAt: { $exists: false } },
        { $set: { lastDayRemindedAt: now, remindedAt: v.remindedAt ?? now } },
      ).exec();
      if (!marked.modifiedCount) continue;
      await tell(
        v,
        'validity_reminder',
        'Last day to pick a new time',
        `${whose(v)} can be given a new time today only (until ${onDay(v.miss!.validUntil)}). After today it is closed${v.miss!.by === 'patient' ? ', and what you paid comes back less the missed-visit fee' : ' and fully refunded'}.`,
      );
      sent++;
    } else if (!lastDay && !v.remindedAt && missedDay < today) {
      const marked = await HomeVisitModel.updateOne(
        { _id: v._id, status: 'missed', remindedAt: { $exists: false } },
        { $set: { remindedAt: now } },
      ).exec();
      if (!marked.modifiedCount) continue;
      await tell(
        v,
        'validity_reminder',
        'Pick a new time for your home visit',
        `${whose(v)} is still valid until ${onDay(v.miss!.validUntil)}: pick a new time in the app${v.miss!.by === 'hospital' ? ', free of charge' : ' at no extra charge'}.`,
      );
      sent++;
    }
  }
  return sent;
}

/** Loads a visit for someone allowed to see it, with the time-based rules applied first. */
async function loadFor(id: string, actor: AuthUser) {
  const before = await getVisit(id);
  const viewer = await viewerOf(before, actor);
  await settle({ _id: before._id });
  const a = await appointmentService.getRecord(before.appointmentId.toString());
  const v = await reconcile((await getVisit(id))!, a);
  return { v, a, viewer };
}

/** A visit with its appointment, as a DTO for `viewer`. */
async function present(v: HomeVisit, viewer: Viewer, a?: Appointment) {
  const [rules, appointment, person] = await Promise.all([
    homeVisitSettingsService.rules(),
    a ?? appointmentService.getRecord(v.appointmentId.toString()),
    viewer.patient ? undefined : personOf(v),
  ]);
  return toDto(v, appointment, viewer, { rules, person });
}

// ─── Payment: the consultation and the home-visit fee, in one online payment ─────────────

/**
 * The visit is confirmed by its payment: booked, with its code. A payment that comes after the
 * hold ran out still confirms it when the time is still free; otherwise it is worth nothing and
 * the payments module gives it back.
 */
async function confirmPaid(id: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const v = await load({ _id: id });
    if (!v || v.paymentStatus === 'paid' || v.paymentStatus === 'refunded') return;
    const apptId = v.appointmentId.toString();
    if (v.status === 'pending_payment') {
      const held = await appointmentService.transitionMode(
        apptId,
        'home_visit',
        ['pending_payment'],
        'booked',
        {
          paymentStatus: 'paid',
        },
      );
      if (!held) {
        // The time was let go at this very moment: take the late-payment way below.
        await transition(v._id, ['pending_payment'], {
          $set: {
            status: 'cancelled',
            cancellation: { by: 'system', reason: HOLD_EXPIRED_REASON, fee: 0, refund: 0, at: new Date() },
          },
          $unset: { holdExpiresAt: 1 },
        });
        continue;
      }
      const confirmed = await transition(v._id, ['pending_payment'], {
        $set: { status: 'booked', paymentStatus: 'paid', verificationCode: newCode() },
        $unset: { holdExpiresAt: 1 },
        $push: { events: event('paid', 'patient') },
      });
      if (!confirmed) continue;
      await announceBooked(confirmed);
      return;
    }
    if (
      v.status === 'cancelled' &&
      v.cancellation?.reason === HOLD_EXPIRED_REASON &&
      v.startsAt > new Date()
    ) {
      // Paid late: the same time, if nobody took it (or a time too close to it) meanwhile.
      const rules = await homeVisitSettingsService.rules();
      const { slots } = await appointmentService
        .homeAvailability(v.doctorId.toString(), v.date, { ...slotRules(rules), noticeMinutes: 0 }, apptId)
        .catch(() => ({ slots: [] as { time: string; available: boolean }[] }));
      const free = slots.some((s) => s.time === hospitalTimeOf(v.startsAt) && s.available);
      const revived =
        free &&
        (await appointmentService
          .transitionMode(apptId, 'home_visit', ['cancelled'], 'booked', {
            holdsSlot: true,
            paymentStatus: 'paid',
          })
          .catch(() => null)); // the slot was taken at this very moment
      if (revived) {
        const back = await transition(v._id, ['cancelled'], {
          $set: { status: 'booked', paymentStatus: 'paid', verificationCode: newCode() },
          $unset: { cancellation: 1 },
          $push: { events: event('paid', 'patient', 'Paid after the hold ran out: the time was still free') },
        });
        if (back) {
          await announceBooked(back);
          return;
        }
      }
    }
    // Cancelled or over meanwhile: worth its fee (0 here), the rest is refunded by the payments module.
    const kept = await HomeVisitModel.updateOne(
      { _id: v._id, paymentStatus: 'unpaid' },
      { $set: { paymentStatus: 'paid' } },
    ).exec();
    if (kept.modifiedCount) {
      await appointmentService.setPaymentStatus(apptId, 'paid');
      await tell(
        v,
        'refund',
        'Payment received for a released time',
        `Your payment for the home visit on ${when(v)} came in after the time was released, so it is being refunded in full. Please book a new time.`,
      );
    }
    return;
  }
  throw AppError.conflict('The home visit is changing, please try again');
}

async function announceBooked(v: HomeVisit) {
  const a = await appointmentService.getRecord(v.appointmentId.toString());
  const doctor = toRef(a.doctorId as Parameters<typeof toRef>[0]).name;
  await tell(
    v,
    'booked',
    'Home visit booked',
    `${whose(v)} with ${doctor} on ${when(v)} is booked (${v.visitNo}). Your visit code is ${v.verificationCode}: tell it to the doctor at the door. We will confirm the doctor's route shortly.`,
  );
  await tellDoctor(
    v,
    'booked',
    'New home visit',
    `${v.visitNo} on ${when(v)} at ${v.address.locality}, ${v.address.city}.`,
  );
  await tellStaff(
    v,
    'booked',
    'New home visit to confirm',
    `${v.visitNo} with ${doctor} on ${when(v)} at ${v.address.locality}, ${v.address.city}. Confirm the doctor's route.`,
  );
}

/** Ends a home visit's wait for its payment no later than `until`, its appointment's too. */
async function shortenVisitHold(id: string, until: Date) {
  const v = await HomeVisitModel.findOneAndUpdate(
    { _id: id, status: 'pending_payment' },
    { $min: { holdExpiresAt: until } },
  )
    .lean<HomeVisit>()
    .exec();
  if (v) await appointmentService.shortenHold(v.appointmentId.toString(), until);
}

registerPayable('home_visit', {
  async describe(id) {
    const v = Types.ObjectId.isValid(id) ? await load({ _id: id }) : null;
    if (!v) return null;
    const now = new Date();
    const closed = v.status === 'cancelled' || v.status === 'expired';
    const holdOver = v.status === 'pending_payment' && (!v.holdExpiresAt || v.holdExpiresAt <= now);
    const released = holdOver || (v.status === 'cancelled' && v.cancellation?.reason === HOLD_EXPIRED_REASON);
    const reason =
      v.paymentStatus !== 'unpaid'
        ? `This home visit is ${v.paymentStatus === 'paid' ? 'already paid' : 'not payable'}`
        : released
          ? 'The time you picked was released because the payment was not completed in time. Please book again.'
          : closed
            ? 'This home visit was cancelled'
            : undefined;
    return {
      patientId: v.patientId.toString(),
      branchId: v.branchId.toString(),
      ...(v.forPerson && { memberId: v.forPerson.memberId.toString() }),
      amount: v.pricing.total,
      // Called off: worth the one fee kept (if any); the rest is given back.
      worth: closed ? (v.cancellation?.fee ?? 0) : v.pricing.total,
      description: `Doctor home visit ${v.visitNo} · ${formatHospitalDate(v.startsAt)}${v.forPerson ? ` · for ${v.forPerson.name}` : ''}`,
      settled: v.paymentStatus === 'paid',
      // Prepaid online only: there is no counter at the patient's door.
      onlineOnly: true,
      ...(closed && { cancelled: true }),
      ...(v.status === 'pending_payment' && !holdOver && v.holdExpiresAt && { holdUntil: v.holdExpiresAt }),
      ...(released && v.paymentStatus === 'unpaid' && { released: true }),
      ...(reason && { notPayableReason: reason }),
    };
  },
  markPaid: (id) => confirmPaid(id),
  /** Refused: the doctor's time is let go sooner, leaving a moment to try again. */
  markFailed: (id) => shortenVisitHold(id, retryHoldUntil()),
  shortenHold: (id, until) => shortenVisitHold(id, until),
  async markRefunded(id) {
    const v = await HomeVisitModel.findOneAndUpdate(
      { _id: id, paymentStatus: 'paid' },
      { $set: { paymentStatus: 'refunded' } },
      { returnDocument: 'after' },
    )
      .lean<HomeVisit>()
      .exec();
    if (v) {
      await appointmentService.setPaymentStatus(v.appointmentId.toString(), 'refunded');
      await announce(v);
    }
  },
  async invoice(id) {
    const v = Types.ObjectId.isValid(id) ? await load({ _id: id }) : null;
    if (!v) return null;
    const a = await appointmentService.getRecord(v.appointmentId.toString());
    const dto = appointmentService.toDto(a);
    const discountLabel = a.followUpOf
      ? 'Follow-up discount'
      : a.usedFreeConsultation
        ? 'Free consultation (membership)'
        : 'Membership discount';
    return {
      billTo: {
        name: v.forPerson?.name ?? dto.patient.name,
        phone: v.contactPhone,
        address: fullAddress(v.address),
      },
      facts: [
        ['Visit no.', v.visitNo],
        ['Home visit', when(v)],
      ],
      items: [
        {
          description: `Consultation · ${dto.doctor.name}`,
          detail: dto.department.name,
          amount: v.pricing.consultationBase,
        },
        {
          description: 'Home-visit fee',
          detail: {
            doctor: "Doctor's home-visit fee",
            area: `Area fee · ${v.address.pincode}`,
            default: 'Standard fee',
          }[v.pricing.feeSource],
          amount: v.pricing.homeVisitFee,
        },
      ],
      adjustments: v.pricing.discount ? [{ label: discountLabel, amount: -v.pricing.discount }] : [],
    };
  },
});

// The visits module marks the appointment done (with the prescription): the visit follows.
onVisitCompleted(async (a) => {
  if (a.mode !== 'home_visit') return;
  try {
    const v = await load({ appointmentId: a._id });
    if (v) await reconcile(v, a);
  } catch (err) {
    logger.warn({ err, appointmentId: a._id.toString() }, 'Home visit completion not recorded');
  }
});

// ─── The service ──────────────────────────────────────────────────────────

export const homeVisitService = {
  config: () => homeVisitSettingsService.config(),

  /** Whether the hospital's doctors visit this address, from which branch, or what to book instead. */
  async serviceability({
    pincode,
    latitude,
    longitude,
    doctorId,
  }: ServiceabilityQuery): Promise<HomeVisitServiceabilityDto> {
    const rules = await homeVisitSettingsService.rules();
    const location = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined;
    const covers = rules.enabled ? await coversOf(rules, { pincode, ...(location && { location }) }) : [];
    const branches = covers.map((c) => ({
      id: c.branchId,
      name: c.branchName,
      by: c.by,
      ...(c.distanceKm !== undefined && { distanceKm: c.distanceKm }),
    }));
    const alternatives = ['hospital_visit', 'video_consultation'] as const;
    if (!rules.enabled)
      return {
        pincode,
        serviceable: false,
        branches,
        message:
          'Home visits are not available right now. You can book a hospital visit or an online video consultation.',
        alternatives: [...alternatives],
      };
    if (!covers.length)
      return {
        pincode,
        serviceable: false,
        branches,
        message: outOfRange(pincode),
        alternatives: [...alternatives],
      };
    if (doctorId) {
      const doctor = await doctorService.getBookable(doctorId);
      const covered = covers.some((c) => c.branchId === doctor.branch.id);
      return {
        pincode,
        serviceable: covered,
        branches,
        doctorCovers: covered,
        message: covered
          ? `${doctor.name} can visit you at home from our ${doctor.branch.name} branch.`
          : `${doctor.branch.name} doesn't make home visits at your address, but our ${covers[0]!.branchName} branch does: pick a doctor from ${covers[0]!.branchName}.`,
        alternatives: covered ? [] : [...alternatives],
      };
    }
    // Patients don't pick a branch for a visit at home: every branch serving the address offers
    // its doctors, and the booking takes the chosen doctor's branch.
    return {
      pincode,
      serviceable: true,
      branches,
      message: `Our doctors make home visits at ${pincode}. Pick any doctor below.`,
      alternatives: [],
    };
  },

  /** The doctor's home-visit times on a date, travel and notice applied. */
  async availability(
    { doctorId, date, visitId }: HomeAvailabilityQuery,
    /** Absent: a visitor choosing a time before signing in. */
    actor?: AuthUser,
  ): Promise<HomeAvailabilityDto> {
    const rules = await homeVisitSettingsService.rules();
    if (date > addHospitalDays(hospitalToday(), rules.maxDaysAhead))
      throw AppError.badRequest(`Home visits can be booked up to ${rules.maxDaysAhead} days ahead`);
    let exceptId: string | undefined;
    if (visitId) {
      if (!actor) throw AppError.unauthorized();
      const v = await getVisit(visitId);
      await viewerOf(v, actor);
      exceptId = v.appointmentId.toString();
    }
    const { slots } = await appointmentService.homeAvailability(doctorId, date, slotRules(rules), exceptId);
    return {
      doctorId,
      date,
      visitMinutes: rules.visitMinutes,
      travelBufferMinutes: rules.travelBufferMinutes,
      minNoticeHours: rules.minNoticeHours,
      slots,
    };
  },

  /** What the visit would cost: the consultation (follow-up or membership prices apply) and the home-visit fee. */
  async quote(
    { doctorId, date, pincode, latitude, longitude, familyMemberId, membership }: HomeQuoteQuery,
    actor: AuthUser,
  ): Promise<HomeQuoteDto> {
    const rules = await homeVisitSettingsService.rules();
    const doctor = await doctorService.getBookable(doctorId);
    const location = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined;
    const covers = await coversOf(rules, { pincode, ...(location && { location }) });
    const consult = await appointmentService.quote({ doctorId, date, familyMemberId, membership }, actor);
    const { fee, source } = feeFor(doctor, covers, rules);
    return {
      consultationBase: consult.baseFee,
      discount: consult.discount,
      consultationFee: consult.fee,
      homeVisitFee: fee,
      feeSource: source,
      total: consult.fee + fee,
      ...(consult.discount > 0 && {
        discountReason: consult.reason === 'follow_up' ? 'Follow-up price' : 'Membership benefit',
      }),
      policy: {
        freeCancellationHours: rules.freeCancellationHours,
        lateCancellationFee: rules.lateCancellationFee,
        missedVisitFee: rules.missedVisitFee,
        validityDays: rules.validityDays,
      },
    };
  },

  /**
   * Books a home visit in the patient app: the address must be served by the doctor's branch, the
   * time one of the doctor's home-visit times. It is held until paid online (consultation and
   * home-visit fee together), then booked with its 4-digit code.
   */
  async book(input: BookHomeVisitInput, actor: AuthUser): Promise<HomeVisitDto> {
    const rules = await homeVisitSettingsService.rules();
    if (!rules.enabled) throw AppError.badRequest('Home visits are not available right now');
    if (input.date > addHospitalDays(hospitalToday(), rules.maxDaysAhead))
      throw AppError.badRequest(`Home visits can be booked up to ${rules.maxDaysAhead} days ahead`);
    const doctor = await doctorService.getBookable(input.doctorId);
    if (!doctor.offersHomeVisit) throw AppError.badRequest('This doctor does not make home visits');

    const saved = input.addressId ? await patientAddressService.getOwn(actor.id, input.addressId) : undefined;
    const address = saved
      ? {
          label: saved.label,
          houseNo: saved.houseNo,
          street: saved.street,
          locality: saved.locality,
          city: saved.city,
          ...(saved.state && { state: saved.state }),
          pincode: saved.pincode,
          ...(saved.landmark && { landmark: saved.landmark }),
        }
      : input.address!;
    const covers = await coversOf(rules, {
      pincode: address.pincode,
      ...(input.location && { location: input.location }),
    });
    assertDoctorCovers(doctor, covers, address.pincode);
    const { fee, source } = feeFor(doctor, covers, rules);
    // Prepaid online only: without the gateway, nothing with a price can be booked.
    if (fee > 0 || doctor.consultationFee > 0) paymentService.assertOnlinePayments();

    const collection = input.homeCollectionBookingId
      ? await this.assertLinkable(input.homeCollectionBookingId, actor.id, input.familyMemberId)
      : undefined;

    const a = await appointmentService.bookHomeVisit(
      { ...input, patientId: actor.id, ...(input.notes && { notes: input.notes }) },
      slotRules(rules),
      { holdUntil: (startsAt) => prepayHoldUntil(new Date(), startsAt), bookedBy: 'patient' },
    );
    const total = a.fee + fee;
    let created: HomeVisit;
    try {
      created = (
        await HomeVisitModel.create({
          visitNo: newVisitNo(),
          appointmentId: a._id,
          patientId: actor.id,
          ...(a.forPerson && { forPerson: a.forPerson }),
          doctorId: doctor.id,
          branchId: doctor.branch.id,
          // Nothing to pay (a free consultation and no fee): booked at once.
          status: total > 0 ? 'pending_payment' : 'booked',
          date: a.date,
          startsAt: a.startsAt,
          ...(total > 0 && { holdExpiresAt: a.holdExpiresAt }),
          address,
          ...(input.location && { location: input.location }),
          contactPhone: input.contactPhone,
          symptoms: input.symptoms,
          ...(input.notes && { notes: input.notes }),
          pricing: {
            consultationBase: a.baseFee,
            discount: a.discount,
            consultationFee: a.fee,
            homeVisitFee: fee,
            feeSource: source,
            total,
          },
          paymentStatus: total > 0 ? 'unpaid' : 'waived',
          ...(total === 0 && { verificationCode: newCode() }),
          ...(collection && { homeCollectionBookingId: new Types.ObjectId(collection.id) }),
          events: [event('requested', 'patient')],
        })
      ).toObject();
    } catch (err) {
      await appointmentService.transitionMode(
        a._id.toString(),
        'home_visit',
        ['pending_payment'],
        'cancelled',
        {
          cancelReason: 'Booking not completed',
        },
      );
      throw err;
    }
    if (total === 0) {
      await appointmentService.transitionMode(a._id.toString(), 'home_visit', ['pending_payment'], 'booked', {
        paymentStatus: 'waived',
      });
      await announceBooked(created);
    }
    return present(created, { patient: true, own: false, manage: false });
  },

  async listMine(patientId: string, { page, limit, scope }: MyHomeVisitsQuery) {
    await settle({ patientId: new Types.ObjectId(patientId) });
    const now = new Date();
    const filter =
      scope === 'upcoming'
        ? {
            patientId,
            $or: [
              { status: { $in: OPEN_STATUSES } },
              { status: 'pending_payment' as const, holdExpiresAt: { $gt: now } },
            ],
          }
        : { patientId, status: { $in: CLOSED_STATUSES } };
    const [rows, total] = await Promise.all([
      HomeVisitModel.find(filter)
        .sort({ startsAt: scope === 'upcoming' ? 1 : -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<HomeVisit[]>()
        .exec(),
      HomeVisitModel.countDocuments(filter).exec(),
    ]);
    const viewer = { patient: true, own: false, manage: false };
    const appts = await appointmentService.getRecords(rows.map((v) => v.appointmentId.toString()));
    const items = await Promise.all(
      rows.map(async (v) => {
        const a = appts.get(v.appointmentId.toString())!;
        return present(await reconcile(v, a), viewer, a);
      }),
    );
    return { items, meta: buildPaginationMeta({ page, limit }, total) };
  },

  /**
   * The Home visits queue (admin panel), apart from the clinic's live queue: staff see every
   * visit; a doctor without that right sees their own.
   */
  async list({ page, limit, date, status, view, doctorId, branchId }: ListHomeVisitsQuery, actor: AuthUser) {
    const seeAll =
      hasPermissions(actor, ['home_visits.view']) || hasPermissions(actor, ['home_visits.manage']);
    const own = await doctorService.findByUserId(actor.id);
    if (!seeAll && !own) throw AppError.forbidden('Only the hospital staff and doctors see home visits');
    const forDoctor = seeAll ? doctorId : own!.id;
    await settle(forDoctor ? { doctorId: new Types.ObjectId(forDoctor) } : {});
    const filter = {
      ...(forDoctor && { doctorId: forDoctor }),
      ...(branchId && { branchId }),
      ...(date && { date }),
      ...(status
        ? { status }
        : view === 'open' && {
            // Done ones stay while their prescription can still be written or changed.
            $or: [
              { status: { $in: OPEN_STATUSES } },
              {
                status: 'completed' as const,
                completedAt: { $gt: new Date(Date.now() - PRESCRIPTION_EDIT_HOURS * 3_600_000) },
              },
            ],
          }),
    };
    const [rows, total] = await Promise.all([
      HomeVisitModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<HomeVisit[]>()
        .exec(),
      HomeVisitModel.countDocuments(filter).exec(),
    ]);
    const manage = hasPermissions(actor, ['home_visits.manage']);
    const appts = await appointmentService.getRecords(rows.map((v) => v.appointmentId.toString()));
    const items = await Promise.all(
      rows.map(async (v) => {
        const a = appts.get(v.appointmentId.toString())!;
        const viewer = { patient: false, manage, own: own?.id === v.doctorId.toString() };
        return present(await reconcile(v, a), viewer, a);
      }),
    );
    return { items, meta: buildPaginationMeta({ page, limit }, total) };
  },

  async get(id: string, actor: AuthUser) {
    const { v, a, viewer } = await loadFor(id, actor);
    return present(v, viewer, a);
  },

  /** Staff: the hospital confirms the visit and the doctor's route. */
  async confirm(id: string, { routeNote }: ConfirmHomeVisitInput, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (!viewer.manage) throw AppError.forbidden('Only the hospital staff confirm home visits');
    if (v.status !== 'booked')
      throw AppError.badRequest(`A ${v.status.replace(/_/g, ' ')} home visit can't be confirmed`);
    const updated = await transition(v._id, ['booked'], {
      $set: { status: 'confirmed', confirmedAt: new Date(), ...(routeNote && { routeNote }) },
      $push: { events: event('confirmed', 'staff', routeNote) },
    });
    if (!updated) throw changedMeanwhile();
    const a = await appointmentService.getRecord(v.appointmentId.toString());
    await tell(
      updated,
      'confirmed',
      'Home visit confirmed',
      `${whose(updated)} with ${toRef(a.doctorId as Parameters<typeof toRef>[0]).name} on ${when(updated)} is confirmed. Keep your visit code ready for the doctor.`,
    );
    return present(updated, viewer, a);
  },

  /** The doctor (or staff for them): left for the patient's home. On the visit's day. */
  async onTheWay(id: string, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (!viewer.own && !viewer.manage)
      throw AppError.forbidden("Only the visit's doctor or the hospital staff can update it");
    if (v.status !== 'confirmed')
      throw AppError.badRequest(
        v.status === 'booked'
          ? 'The hospital has to confirm this visit first'
          : `A ${v.status.replace(/_/g, ' ')} visit can't be started`,
      );
    if (v.date !== hospitalToday()) throw AppError.badRequest(`This visit is on ${onDay(v.date)}`);
    const updated = await transition(v._id, ['confirmed'], {
      $set: { status: 'on_the_way', onTheWayAt: new Date() },
      $push: { events: event('on_the_way', viewer.own ? 'doctor' : 'staff') },
    });
    if (!updated) throw changedMeanwhile();
    await tell(
      updated,
      'on_the_way',
      'The doctor is on the way',
      `The doctor has left for the home visit (${when(updated)}). Keep your visit code ready: ${updated.verificationCode}.`,
    );
    return present(updated, viewer);
  },

  /**
   * The doctor is at the door and checked the patient's 4-digit code: the visit starts (the
   * appointment is checked in, so the prescription can be written). Staff may let the doctor in
   * without the code, saying why.
   */
  async reached(id: string, input: ReachedInput, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (!viewer.own && !viewer.manage)
      throw AppError.forbidden("Only the visit's doctor or the hospital staff can update it");
    if (v.status !== 'confirmed' && v.status !== 'on_the_way')
      throw AppError.badRequest(
        v.status === 'booked'
          ? 'The hospital has to confirm this visit first'
          : `A ${v.status.replace(/_/g, ' ')} visit can't be marked reached`,
      );
    if (v.date !== hospitalToday()) throw AppError.badRequest(`This visit is on ${onDay(v.date)}`);
    const by = viewer.own ? 'doctor' : 'staff';
    let proof: Record<string, unknown>;
    if (input.overrideReason) {
      if (!viewer.manage)
        throw AppError.forbidden('Only the hospital staff can let the doctor in without the code');
      proof = {
        codeOverride: { reason: input.overrideReason, by: new Types.ObjectId(actor.id), at: new Date() },
      };
    } else {
      if (v.codeAttempts >= MAX_CODE_ATTEMPTS)
        throw AppError.badRequest('Too many wrong codes: ask the hospital to confirm the visit');
      if (input.code !== v.verificationCode) {
        await HomeVisitModel.updateOne({ _id: v._id }, { $inc: { codeAttempts: 1 } }).exec();
        const left = MAX_CODE_ATTEMPTS - v.codeAttempts - 1;
        throw AppError.badRequest(
          left > 0
            ? `That code is not right. ${left} attempt${left === 1 ? '' : 's'} left.`
            : 'Too many wrong codes: ask the hospital to confirm the visit',
        );
      }
      proof = { codeVerifiedAt: new Date() };
    }
    const updated = await transition(v._id, ['confirmed', 'on_the_way'], {
      $set: { status: 'reached', reachedAt: new Date(), ...proof },
      $push: {
        events: event('reached', by, input.overrideReason && `Without the code: ${input.overrideReason}`),
      },
    });
    if (!updated) throw changedMeanwhile();
    await appointmentService.transitionMode(
      v.appointmentId.toString(),
      'home_visit',
      ['booked'],
      'checked_in',
    );
    return present(updated, viewer);
  },

  /** Marks the visit done (the prescription can be written with it, or within the edit window after). */
  async complete(id: string, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (!viewer.own && !viewer.manage)
      throw AppError.forbidden("Only the visit's doctor or the hospital staff can update it");
    if (v.status !== 'reached')
      throw AppError.badRequest(
        v.status === 'completed'
          ? 'This visit is already marked done'
          : "Check the patient's code at the door first",
      );
    // The same as a clinic visit: completing the appointment tells the patient and the visit follows.
    await appointmentService.updateStatus(v.appointmentId.toString(), { status: 'completed' });
    return this.get(id, actor);
  },

  /** The visit can't happen: the patient wasn't home (the doctor) or the hospital's side (doctor or staff). */
  async missed(id: string, { by, reason }: MissedInput, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (!viewer.own && !viewer.manage)
      throw AppError.forbidden("Only the visit's doctor or the hospital staff can update it");
    if (!['booked', 'confirmed', 'on_the_way'].includes(v.status))
      throw AppError.badRequest(`A ${v.status.replace(/_/g, ' ')} visit can't be marked missed`);
    // Not home: only once the doctor went, at the visit's time.
    if (by === 'patient' && v.status !== 'on_the_way' && v.startsAt > new Date())
      throw AppError.badRequest(
        "A patient can only be marked not at home once the doctor has gone, at the visit's time",
      );
    const rules = await homeVisitSettingsService.rules();
    const updated = await markMissed(v, by, reason, viewer.own ? 'doctor' : 'staff', rules);
    if (!updated) throw changedMeanwhile();
    return present(updated, viewer);
  },

  /**
   * Cancels a visit. The patient: per their terms (shown before they confirm): one fee at most.
   * Staff: the hospital calls it off, so everything goes back, the home-visit fee too.
   */
  async cancel(id: string, { reason }: CancelHomeVisitInput, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (viewer.patient) {
      const rules = await homeVisitSettingsService.rules();
      const { held } = await money(id);
      const terms = patientTerms({ ...v, held }, rules, hospitalToday());
      if (!terms.canCancel)
        throw AppError.badRequest(
          v.status === 'missed'
            ? 'This visit can no longer be used'
            : `A ${v.status.replace(/_/g, ' ')} home visit can't be cancelled`,
        );
      const closed = await close(
        v,
        {
          by: 'patient',
          reason: reason ?? 'Cancelled by the patient',
          fee: terms.cancelFee,
          ...(terms.cancelFeeReason && { feeReason: terms.cancelFeeReason }),
        },
        [v.status],
      );
      if (!closed) throw changedMeanwhile();
      await tellStaff(
        closed,
        'cancelled',
        'Home visit cancelled by patient',
        `${closed.visitNo} on ${when(closed)} at ${closed.address.locality} was cancelled by the patient.`,
      );
      if (held > 0)
        await tell(
          closed,
          'cancelled',
          'Home visit cancelled',
          `${whose(closed)} on ${when(closed)} is cancelled. ${rupees(terms.cancelRefund)} is on its way back to you${terms.cancelFee ? ` (the ${FEE_REASON_TEXT[terms.cancelFeeReason!]} of ${rupees(terms.cancelFee)} is kept)` : ''}.`,
        );
      return present(closed, viewer);
    }
    if (!viewer.manage) throw AppError.forbidden('Ask the hospital staff to cancel a home visit');
    if (!reason || reason.length < 3)
      throw AppError.badRequest('Give a reason (at least 3 characters): the patient is told');
    if (CLOSED_STATUSES.includes(v.status) || v.status === 'reached')
      throw AppError.badRequest(`A ${v.status.replace(/_/g, ' ')} home visit can't be cancelled`);
    const why = reason ?? 'Cancelled by the hospital';
    const closed = await close(v, { by: 'staff', reason: why, fee: 0 }, [v.status]);
    if (!closed) throw changedMeanwhile();
    const { refunded } = await money(id);
    await tell(
      closed,
      'cancelled',
      'Home visit cancelled by the hospital',
      `We're sorry: ${whose(closed).toLowerCase()} on ${when(closed)} had to be cancelled (${why}).${refunded ? ` Everything you paid, ${rupees(refunded)} with the home-visit fee, is on its way back to you.` : ''}`,
    );
    return present(closed, viewer);
  },

  /**
   * A new time. The patient: before the cut-off and within the limit, or after a miss (free, not
   * counted; on the patient's side up to the last valid day, where the credit lasts). Staff: any
   * time, free. The hospital confirms the new time again.
   */
  async reschedule(id: string, { date, time }: RescheduleHomeVisitInput, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    const rules = await homeVisitSettingsService.rules();
    if (date > addHospitalDays(hospitalToday(), rules.maxDaysAhead))
      throw AppError.badRequest(`Home visits can be booked up to ${rules.maxDaysAhead} days ahead`);
    const missed = v.status === 'missed';
    if (viewer.patient) {
      const { held } = await money(id);
      const terms = patientTerms({ ...v, held }, rules, hospitalToday());
      if (!terms.canReschedule)
        throw AppError.badRequest(
          terms.reschedulesLeft === 0 && !missed
            ? `This visit was already moved ${rules.maxReschedules} times: please contact the hospital to change it`
            : `Home visits can be moved up to ${rules.rescheduleCutoffHours} hours before they start`,
        );
      if (terms.rescheduleUntil && date > terms.rescheduleUntil)
        throw AppError.badRequest(
          `Your visit can be used until ${onDay(terms.rescheduleUntil)}: pick a date up to then`,
        );
    } else {
      if (!viewer.manage) throw AppError.forbidden('Ask the hospital staff to move a home visit');
      if (!['booked', 'confirmed', 'missed'].includes(v.status))
        throw AppError.badRequest(`A ${v.status.replace(/_/g, ' ')} home visit can't be moved`);
    }
    const counted = viewer.patient && !missed;
    const a = await appointmentService.moveHomeVisit(
      v.appointmentId.toString(),
      { date, time },
      slotRules(rules),
      {
        from: missed ? ['missed'] : ['booked'],
        countReschedule: counted,
      },
    );
    const updated = await transition(v._id, [v.status], {
      $set: { status: 'booked', date: a.date, startsAt: a.startsAt, codeAttempts: 0 },
      $unset: { confirmedAt: 1, onTheWayAt: 1, miss: 1, remindedAt: 1, lastDayRemindedAt: 1 },
      ...(counted && { $inc: { rescheduleCount: 1 } }),
      $push: { events: event('rescheduled', viewer.patient ? 'patient' : 'staff', `To ${when(a)}`) },
    });
    if (!updated) throw changedMeanwhile();
    if (!viewer.patient)
      await tell(
        updated,
        'rescheduled',
        'Home visit moved',
        `${whose(updated)} is now on ${when(updated)}, free of charge.`,
      );
    else
      await tellStaff(
        updated,
        'rescheduled',
        'Home visit moved by patient',
        `${updated.visitNo} is now on ${when(updated)}. Confirm the doctor's route again.`,
      );
    await tellDoctor(
      updated,
      'rescheduled',
      'Home visit moved',
      `${updated.visitNo} is now on ${when(updated)}.`,
    );
    return present(updated, viewer, a);
  },

  /** A home sample collection of the same person's, kept alongside this visit (each goes its own way). */
  /** The home visits holding these appointments, by appointment id (combined bookings). */
  async byAppointments(appointmentIds: string[]) {
    if (!appointmentIds.length) return new Map<string, HomeVisit>();
    const found = await HomeVisitModel.find({ appointmentId: { $in: appointmentIds } })
      .lean<HomeVisit[]>()
      .exec();
    return new Map(found.map((v) => [v.appointmentId.toString(), v]));
  },

  async assertLinkable(bookingId: string, patientId: string, familyMemberId?: string) {
    const c = await homeCollectionService.linkSummary(bookingId);
    if (!c || c.patientId !== patientId) throw AppError.notFound('Home collection booking not found');
    if ((c.memberId ?? '') !== (familyMemberId ?? ''))
      throw AppError.badRequest('That home collection is for someone else');
    if (c.closed) throw AppError.badRequest('That home collection is already closed');
    return c;
  },

  async linkCollection(id: string, bookingId: string, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (!viewer.patient) throw AppError.forbidden('Only the patient links their bookings');
    if (CLOSED_STATUSES.includes(v.status)) throw AppError.badRequest('This home visit is closed');
    await this.assertLinkable(bookingId, actor.id, v.forPerson?.memberId.toString());
    const updated = await HomeVisitModel.findOneAndUpdate(
      { _id: v._id },
      {
        $set: { homeCollectionBookingId: new Types.ObjectId(bookingId) },
        $push: { events: event('collection_linked', 'patient') },
      },
      { returnDocument: 'after' },
    )
      .lean<HomeVisit>()
      .exec();
    return present(updated!, viewer);
  },

  async unlinkCollection(id: string, actor: AuthUser) {
    const { v, viewer } = await loadFor(id, actor);
    if (!viewer.patient) throw AppError.forbidden('Only the patient links their bookings');
    const updated = await HomeVisitModel.findOneAndUpdate(
      { _id: v._id },
      { $unset: { homeCollectionBookingId: 1 } },
      { returnDocument: 'after' },
    )
      .lean<HomeVisit>()
      .exec();
    return present(updated!, viewer);
  },

  /** The worker: the time-based rules over every visit, and the reminders. */
  async sweep(now = new Date()) {
    const settled = await settle({}, now);
    const reminded = await remind(now);
    return { ...settled, reminded };
  },
};
