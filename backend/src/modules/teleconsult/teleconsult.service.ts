import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { logger } from '../../core/logger.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import { hospitalDateTime, hospitalDayRange } from '../../core/time/hospital-time.js';
import { env } from '../../config/env.js';
import { storage } from '../../infra/storage.js';
import {
  appointmentService,
  MAX_PATIENT_RESCHEDULES,
  onVideoPaid,
  onVideoPaymentFailed,
  type Appointment,
  type AppointmentStatus,
  type VideoPaymentOutcome,
} from '../appointments/index.js';
import { doctorService } from '../doctors/index.js';
import { paymentService, registerRefundSource, retryHoldUntil } from '../payments/index.js';
import { userService, type UserDto } from '../users/index.js';
import { teleconsultNotify, type Names } from './notify.js';
import { teleconsultSettingsService } from './settings.service.js';
import {
  ConsultationModel,
  PrescriptionModel,
  SignalModel,
  type Consultation,
  type ConsultationStatus,
  type Participant,
  type SignalType,
} from './teleconsult.model.js';
import {
  ATTACHABLE_STATUSES,
  cancelDecision,
  dueAction,
  FINAL_STATUSES,
  isOnline,
  joinProblem,
  joinWindow,
  MAX_ATTACHMENTS,
  EXPIRED_DRAFT_HOURS,
  MAX_OPEN_HOLDS,
  paymentStateOf,
  percentOf,
  rescheduleDecision,
  statusAfterJoin,
  type DueAction,
  type TeleconsultPolicy,
} from './teleconsult.policy.js';
import type {
  BookConsultationInput,
  CancelConsultationInput,
  CompleteConsultationInput,
  ConsultationDto,
  DoctorUnavailableInput,
  JoinRoomDto,
  JoinRoomInput,
  ListConsultationsQuery,
  MyConsultationsQuery,
  PollRoomInput,
  RescheduleConsultationInput,
  RoomStateDto,
  SendSignalInput,
} from './teleconsult.validators.js';

const oid = (id: string) => new Types.ObjectId(id);
const idOf = (ref: unknown) =>
  typeof ref === 'object' && ref !== null && '_id' in ref ? String(ref._id) : String(ref);

/** How often the room is polled (signalling and presence). */
export const POLL_INTERVAL_MS = 1500;

const OPEN_STATUSES: ConsultationStatus[] = [
  'awaiting_payment',
  'scheduled',
  'waiting',
  'in_progress',
  'doctor_unavailable',
];

/** Files patients may upload, recognised by their first bytes. */
const ALLOWED_FILES = [
  { mimeType: 'application/pdf', extension: '.pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  { mimeType: 'image/jpeg', extension: '.jpg', magic: [0xff, 0xd8, 0xff] },
  { mimeType: 'image/png', extension: '.png', magic: [0x89, 0x50, 0x4e, 0x47] },
];

function cleanFileName(name: string, extension: string) {
  const base = name
    .replace(/\.[^.]*$/, '')
    .replace(/[^\w\s.()-]/g, '')
    .trim()
    .slice(0, 100);
  return `${base || 'document'}${extension}`;
}

export function iceServers() {
  const list = (v?: string) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const stun = list(env.WEBRTC_STUN_URLS);
  const turn = list(env.WEBRTC_TURN_URLS);
  return [
    ...(stun.length ? [{ urls: stun }] : []),
    ...(turn.length
      ? [
          {
            urls: turn,
            ...(env.WEBRTC_TURN_USERNAME && { username: env.WEBRTC_TURN_USERNAME }),
            ...(env.WEBRTC_TURN_CREDENTIAL && { credential: env.WEBRTC_TURN_CREDENTIAL }),
          },
        ]
      : []),
  ];
}

// --- Who is looking --------------------------------------------------------------------------

export type ViewerKind = 'patient' | 'doctor' | 'staff';
export interface Viewer {
  kind: ViewerKind;
  actor: AuthUser;
  /** Staff with teleconsult.manage (reschedule, cancel, refund, mark unavailable). */
  canManage: boolean;
}

/** The doctor profile a staff account runs consultations as, if it may (teleconsult.conduct). */
async function linkedDoctorId(actor: AuthUser) {
  if (!hasPermissions(actor, ['teleconsult.conduct'])) return null;
  return (await doctorService.findByUserId(actor.id))?.id ?? null;
}

/**
 * Who the actor is to this consultation; 404 when they may not see it at all. Lists pass the
 * actor's doctor id, so it isn't looked up again for every row.
 */
async function viewerOf(c: Consultation, actor: AuthUser, ownDoctorId?: string | null): Promise<Viewer> {
  if (actor.role === 'patient') {
    if (c.patientId.toString() !== actor.id) throw AppError.notFound('Consultation not found');
    return { kind: 'patient', actor, canManage: false };
  }
  const canManage = hasPermissions(actor, ['teleconsult.manage']);
  const doctorId = ownDoctorId === undefined ? await linkedDoctorId(actor) : ownDoctorId;
  if (doctorId === c.doctorId.toString()) return { kind: 'doctor', actor, canManage };
  if (hasPermissions(actor, ['teleconsult.view'])) return { kind: 'staff', actor, canManage };
  throw AppError.notFound('Consultation not found');
}

function participantOf(viewer: Viewer): Participant {
  if (viewer.kind === 'staff')
    throw AppError.forbidden('Only the patient and their doctor can take part in the consultation');
  return viewer.kind;
}

// --- Loading and the clock -----------------------------------------------------------------

async function findRaw(id: string) {
  if (!Types.ObjectId.isValid(id)) throw AppError.notFound('Consultation not found');
  const c = await ConsultationModel.findById(id).lean<Consultation>().exec();
  if (!c) throw AppError.notFound('Consultation not found');
  return c;
}

const event = (type: string, by: Consultation['events'][number]['by'], note?: string) => ({
  at: new Date(),
  type,
  by,
  ...(note && { note }),
});

/** Conditional update: only if the consultation is still in one of `from`. Null if it moved meanwhile. */
function transition(
  id: Types.ObjectId | string,
  from: ConsultationStatus[],
  update: Record<string, unknown>,
) {
  return ConsultationModel.findOneAndUpdate({ _id: id, status: { $in: from } }, update, {
    returnDocument: 'after',
  })
    .lean<Consultation>()
    .exec();
}

async function namesOf(c: Consultation): Promise<Names> {
  const a = await appointmentService.getRecord(c.appointmentId.toString()).catch(() => null);
  const dto = a && appointmentService.toDto(a);
  return {
    doctorName: dto?.doctor.name || 'your doctor',
    patientName: a?.forPerson?.name ?? (dto?.patient.name || 'The patient'),
  };
}

/** Never lets a notification problem fail the action. */
function notifyLater(c: Consultation, send: (names: Names) => Promise<void>) {
  return namesOf(c)
    .then(send)
    .catch((err: unknown) =>
      logger.warn({ err, consultationId: c._id.toString() }, 'Teleconsult notification failed'),
    );
}

// --- Refunds -------------------------------------------------------------------------------

/** Sends the refund recorded on a consultation (pending or failed) through the payment gateway. */
async function executeRefund(id: Types.ObjectId | string) {
  const c = await ConsultationModel.findById(id).lean<Consultation>().exec();
  const r = c?.refund;
  if (!c || !r || (r.status !== 'pending' && r.status !== 'failed')) return c;
  const appointmentId = c.appointmentId.toString();
  const payment = await paymentService.findPaid('appointment', appointmentId);
  let set: Record<string, unknown>;
  if (!payment) {
    set = { 'refund.status': 'failed', 'refund.error': 'No settled payment was found for this consultation' };
  } else {
    try {
      const result = await paymentService.refund(payment.id, r.amount, {
        consultationId: c._id.toString(),
        reason: r.reason.slice(0, 200),
      });
      set = {
        'refund.status': result.provider === 'manual' ? 'manual' : 'processed',
        'refund.provider': result.provider,
        ...(result.refundId && { 'refund.refundId': result.refundId }),
        ...(result.provider !== 'manual' && { 'refund.processedAt': new Date() }),
      };
      if (r.amount >= payment.amount) await appointmentService.setPaymentStatus(appointmentId, 'refunded');
    } catch (err) {
      logger.error({ err, consultationId: c._id.toString() }, 'Video consultation refund failed');
      set = {
        'refund.status': 'failed',
        'refund.error': err instanceof Error ? err.message.slice(0, 200) : 'Refund failed',
      };
    }
  }
  return ConsultationModel.findByIdAndUpdate(
    c._id,
    { $set: set, ...(set['refund.status'] !== 'failed' && { $unset: { 'refund.error': 1 } }) },
    { returnDocument: 'after' },
  )
    .lean<Consultation>()
    .exec();
}

/**
 * Refunds `percent` of what was paid, once per consultation. Nothing happens when nothing was
 * paid (free or unpaid), or when a refund was already recorded (no double refunds).
 */
async function refund(c: Consultation, percent: number, reason: string): Promise<Consultation> {
  if (percent <= 0) return c;
  const a = await appointmentService.getRecord(c.appointmentId.toString());
  if (a.paymentStatus !== 'paid') return c;
  const amount = percentOf(a.fee, percent);
  if (amount <= 0) return c;
  const claimed = await ConsultationModel.findOneAndUpdate(
    { _id: c._id, refund: { $exists: false } },
    { $set: { refund: { amount, percent, status: 'pending', reason, requestedAt: new Date() } } },
    { returnDocument: 'after' },
  )
    .lean<Consultation>()
    .exec();
  if (!claimed) return (await ConsultationModel.findById(c._id).lean<Consultation>().exec()) ?? c;
  return (await executeRefund(c._id)) ?? claimed;
}

registerRefundSource(async ({ from, to, branchId }) => {
  const [row] = await ConsultationModel.aggregate<{ total: number }>([
    {
      $match: {
        'refund.status': 'processed',
        'refund.processedAt': { $gte: from, $lt: to },
      },
    },
    ...(branchId
      ? [
          {
            $lookup: { from: 'appointments', localField: 'appointmentId', foreignField: '_id', as: 'visit' },
          },
          { $match: { 'visit.branchId': new Types.ObjectId(branchId) } },
        ]
      : []),
    { $group: { _id: null, total: { $sum: '$refund.amount' } } },
  ]).exec();
  return row?.total ?? 0;
});

// --- What the clock decides ---------------------------------------------------------------

async function apply(c: Consultation, action: DueAction, policy: TeleconsultPolicy, now: Date) {
  const id = c._id;
  switch (action) {
    case 'expire': {
      await appointmentService.expireHold(c.appointmentId.toString(), now);
      const a = await appointmentService.getRecord(c.appointmentId.toString());
      // The payment came in meanwhile: the payment hook confirms it, nothing to expire.
      if (a.status !== 'cancelled')
        return (await ConsultationModel.findById(id).lean<Consultation>().exec()) ?? c;
      const expired = await transition(id, ['awaiting_payment'], {
        $set: { status: 'expired' },
        $push: {
          events: event(
            'expired',
            'system',
            c.paymentFailedAt ? 'Payment failed' : 'Payment not completed in time',
          ),
        },
      });
      if (expired) await notifyLater(expired, (n) => teleconsultNotify.expired(expired, n));
      return expired ?? c;
    }
    case 'remind': {
      const reminded = await ConsultationModel.findOneAndUpdate(
        { _id: id, status: 'scheduled', reminderSentAt: { $exists: false } },
        { $set: { reminderSentAt: now } },
        { returnDocument: 'after' },
      )
        .lean<Consultation>()
        .exec();
      if (reminded) await notifyLater(reminded, (n) => teleconsultNotify.reminder(reminded, n));
      return reminded ?? c;
    }
    case 'doctor_unavailable': {
      const reason = 'The doctor did not join';
      const updated = await ConsultationModel.findOneAndUpdate(
        {
          _id: id,
          status: 'waiting',
          // Not if the doctor came (back) meanwhile. Null also matches "never set".
          doctorJoinedAt: c.doctorJoinedAt ?? null,
          doctorLastSeenAt: c.doctorLastSeenAt ?? null,
        },
        {
          $set: { status: 'doctor_unavailable', unavailableReason: reason, freeReschedule: true },
          $push: { events: event('doctor_unavailable', 'system', reason) },
        },
        { returnDocument: 'after' },
      )
        .lean<Consultation>()
        .exec();
      if (updated) await notifyLater(updated, (n) => teleconsultNotify.doctorUnavailable(updated, n, reason));
      return updated ?? c;
    }
    case 'missed': {
      let missed = await ConsultationModel.findOneAndUpdate(
        c.status === 'waiting'
          ? { _id: id, status: 'waiting', patientLastSeenAt: c.patientLastSeenAt ?? null }
          : { _id: id, status: 'scheduled', patientJoinedAt: { $exists: false } },
        {
          $set: { status: 'missed' },
          $push: {
            events: event(
              'missed',
              'system',
              c.status === 'waiting' ? 'The patient left before the doctor came' : 'The patient did not join',
            ),
          },
        },
        { returnDocument: 'after' },
      )
        .lean<Consultation>()
        .exec();
      if (!missed) return c;
      await appointmentService.transitionVideo(
        c.appointmentId.toString(),
        ['booked', 'checked_in'],
        'no_show',
      );
      missed = await refund(missed, policy.missedRefundPercent, 'Missed consultation (hospital policy)');
      const final = missed;
      await notifyLater(final, (n) => teleconsultNotify.missed(final, n));
      return final;
    }
  }
}

/** Applies whatever the clock says is due (a few steps at most), and returns the fresh record. */
async function reconcile(c: Consultation, policy: TeleconsultPolicy, now = new Date()) {
  let current = c;
  for (let i = 0; i < 3; i++) {
    const action = dueAction(current, now, policy);
    if (!action) break;
    const next = await apply(current, action, policy, now);
    const unchanged =
      next.status === current.status && next.reminderSentAt?.getTime() === current.reminderSentAt?.getTime();
    current = next;
    if (unchanged) break; // nothing changed (another request got there first, or a payment came in)
  }
  return current;
}

async function load(id: string, policy?: TeleconsultPolicy) {
  return reconcile(await findRaw(id), policy ?? (await teleconsultSettingsService.policy()));
}

/** The steps of a consultation the patient sees in their own activity list. */
const PATIENT_EVENTS = new Set([
  'payment_pending',
  'payment_failed',
  'booked',
  'confirmed',
  'confirmed_late',
  'expired',
  'late_payment_refunded',
  'rescheduled',
  'cancelled',
  'missed',
  'doctor_unavailable',
  'completed',
]);

// --- DTO ---------------------------------------------------------------------------------

/** What a DTO needs besides the consultation itself, loaded for a whole page at once. */
interface Related {
  appointments: Map<string, Appointment>;
  holders: Map<string, UserDto>;
  /** Consultations that have a prescription. */
  prescribed: Set<string>;
}

async function loadRelated(list: Consultation[], withHolders: boolean): Promise<Related> {
  const [appointments, holders, prescriptions] = await Promise.all([
    appointmentService.getRecords(list.map((c) => c.appointmentId.toString())),
    withHolders
      ? userService.getByIds([...new Set(list.map((c) => c.patientId.toString()))])
      : new Map<string, UserDto>(),
    PrescriptionModel.find({ consultationId: { $in: list.map((c) => c._id) } }, { consultationId: 1 })
      .lean()
      .exec(),
  ]);
  return {
    appointments,
    holders,
    prescribed: new Set(prescriptions.map((p) => p.consultationId.toString())),
  };
}

async function patientDetails(a: Appointment, related?: Related) {
  const holderId = idOf(a.patientId);
  const holder = related?.holders.get(holderId) ?? (await userService.getById(holderId).catch(() => null));
  return {
    name: a.forPerson?.name ?? holder?.name ?? '',
    ...(a.forPerson && { relation: a.forPerson.relation }),
    accountHolder: holder?.name ?? '',
    ...((holder?.mobile ?? holder?.phone) && { phone: holder?.mobile ?? holder?.phone }),
    // The account holder's own profile details only describe them, not a family member.
    ...(!a.forPerson && holder?.gender && { gender: holder.gender }),
    ...(!a.forPerson && holder?.dateOfBirth && { dateOfBirth: holder.dateOfBirth }),
    ...(!a.forPerson && holder?.bloodGroup && { bloodGroup: holder.bloodGroup }),
  };
}

async function toDto(
  c: Consultation,
  viewer: Viewer,
  policy: TeleconsultPolicy,
  now = new Date(),
  related?: Related,
): Promise<ConsultationDto> {
  const appointmentId = c.appointmentId.toString();
  const a = related?.appointments.get(appointmentId) ?? (await appointmentService.getRecord(appointmentId));
  const appointment = appointmentService.toDto(a);
  const { opensAt, closesAt } = joinWindow(c, policy);
  const who: Participant | null = viewer.kind === 'staff' ? null : viewer.kind;
  const blocked = who ? joinProblem(c, who, now, policy) : 'Only the patient and their doctor can join';
  const by = viewer.kind === 'patient' ? 'patient' : 'staff';
  const mayAct = viewer.kind === 'patient' || viewer.canManage;
  const cancel = cancelDecision(c, by, now, policy);
  const move = rescheduleDecision(c, by, a.rescheduleCount ?? 0, MAX_PATIENT_RESCHEDULES, now, policy);
  const paid = a.paymentStatus === 'paid';
  const staffView = viewer.kind !== 'patient';
  const hasPrescription = related
    ? related.prescribed.has(c._id.toString())
    : await PrescriptionModel.exists({ consultationId: c._id }).then(Boolean);
  return {
    id: c._id.toString(),
    status: c.status,
    paymentState: paymentStateOf(c, a.paymentStatus),
    appointment,
    doctor: appointment.doctor,
    startsAt: c.startsAt.toISOString(),
    endsAt: c.endsAt.toISOString(),
    ...(c.status === 'awaiting_payment' &&
      c.holdExpiresAt && {
        holdExpiresAt: c.holdExpiresAt.toISOString(),
        holdSecondsLeft: Math.max(0, Math.ceil((c.holdExpiresAt.getTime() - now.getTime()) / 1000)),
      }),
    symptoms: c.symptoms,
    ...(c.concerns && { concerns: c.concerns }),
    attachments: c.attachments.map((f) => ({
      id: f._id.toString(),
      fileName: f.fileName,
      mimeType: f.mimeType,
      size: f.size,
      uploadedAt: f.uploadedAt.toISOString(),
    })),
    joinOpensAt: opensAt.toISOString(),
    joinClosesAt: closesAt.toISOString(),
    canJoin: !blocked,
    ...(blocked && { joinBlockedReason: blocked }),
    ...(c.patientJoinedAt && { patientJoinedAt: c.patientJoinedAt.toISOString() }),
    ...(c.doctorJoinedAt && { doctorJoinedAt: c.doctorJoinedAt.toISOString() }),
    ...(c.startedAt && { startedAt: c.startedAt.toISOString() }),
    ...(c.completedAt && { completedAt: c.completedAt.toISOString() }),
    canCancel: mayAct && cancel.allowed,
    cancelRefundPercent: paid ? cancel.percent : 0,
    cancelRefundAmount: paid ? percentOf(a.fee, cancel.percent) : 0,
    canReschedule: mayAct && move.allowed,
    freeReschedule: c.freeReschedule ?? false,
    hasPrescription,
    ...(c.unavailableReason && { unavailableReason: c.unavailableReason }),
    ...(c.cancelReason && { cancelReason: c.cancelReason }),
    ...(c.cancelledBy && { cancelledBy: c.cancelledBy }),
    ...(c.refund && {
      refund: {
        amount: c.refund.amount,
        percent: c.refund.percent,
        status: c.refund.status,
        reason: c.refund.reason,
        ...(c.refund.provider && { provider: c.refund.provider }),
        ...(c.refund.refundId && { refundId: c.refund.refundId }),
        ...(staffView && c.refund.error && { error: c.refund.error }),
        requestedAt: c.refund.requestedAt.toISOString(),
        ...(c.refund.processedAt && { processedAt: c.refund.processedAt.toISOString() }),
      },
    }),
    ...(staffView && { patient: await patientDetails(a, related) }),
    ...(staffView && c.doctorNotes && { doctorNotes: c.doctorNotes }),
    events: c.events
      .filter((e) => staffView || PATIENT_EVENTS.has(e.type))
      .map((e) => ({
        at: e.at.toISOString(),
        type: e.type,
        by: e.by,
        ...(staffView && e.note && { note: e.note }),
      })),
    createdAt: c.createdAt.toISOString(),
  };
}

// --- Signalling --------------------------------------------------------------------------

async function postSignal(c: Consultation, from: Participant, type: SignalType, payload?: string) {
  const bumped = await ConsultationModel.findByIdAndUpdate(
    c._id,
    { $inc: { signalSeq: 1 } },
    { returnDocument: 'after', projection: { signalSeq: 1 } },
  )
    .lean<Pick<Consultation, 'signalSeq'>>()
    .exec();
  const seq = bumped!.signalSeq;
  await SignalModel.create({
    consultationId: c._id,
    seq,
    from,
    to: from === 'patient' ? 'doctor' : 'patient',
    type,
    ...(payload !== undefined && { payload }),
  });
  return seq;
}

async function roomState(
  c: Consultation,
  who: Participant,
  after: number,
  now = new Date(),
): Promise<RoomStateDto> {
  const signals = await SignalModel.find({ consultationId: c._id, to: who, seq: { $gt: after } })
    .sort({ seq: 1 })
    .limit(200)
    .lean()
    .exec();
  const patientOnline = isOnline(c.patientLastSeenAt, now);
  const doctorOnline = isOnline(c.doctorLastSeenAt, now);
  return {
    consultationId: c._id.toString(),
    status: c.status,
    you: who,
    patientOnline,
    doctorOnline,
    peerOnline: who === 'patient' ? doctorOnline : patientOnline,
    ...(c.startedAt && { startedAt: c.startedAt.toISOString() }),
    signals: signals.map((s) => ({
      seq: s.seq,
      from: s.from,
      type: s.type,
      ...(s.payload && { payload: s.payload }),
    })),
    lastSeq: signals.length ? signals[signals.length - 1]!.seq : after,
  };
}

// --- When a payment comes in ---------------------------------------------------------------

/** Whether a payment ever confirmed this consultation. */
const wasConfirmed = (c: Consultation) =>
  c.events.some((e) => e.type === 'confirmed' || e.type === 'confirmed_late');

/** Paid for a booking that was released or cancelled: gives the money back in full, once. */
async function refundLatePayment(c: Consultation) {
  const refunded = await refund(c, 100, 'Payment received after the booking was released or cancelled');
  const first = await ConsultationModel.updateOne(
    { _id: c._id, 'events.type': { $ne: 'late_payment_refunded' } },
    { $push: { events: event('late_payment_refunded', 'system') } },
  ).exec();
  if (first.modifiedCount)
    await notifyLater(refunded, (n) => teleconsultNotify.latePaymentRefunded(refunded, n));
}

/** Can run more than once for a payment (verify, the webhook, and repeated webhooks). */
async function handleVideoPaid(appointmentId: string, outcome: VideoPaymentOutcome) {
  const c = await ConsultationModel.findOne({ appointmentId: oid(appointmentId) })
    .lean<Consultation>()
    .exec();
  if (!c) return;
  if (outcome === 'slot_lost') {
    // A repeated webhook for a booking confirmed earlier and cancelled since: the cancellation
    // policy already decided its refund.
    if (!wasConfirmed(c)) await refundLatePayment(c);
    return;
  }
  const a = await appointmentService.getRecord(appointmentId);
  const confirmed = await transition(c._id, ['awaiting_payment', 'expired'], {
    $set: { status: 'scheduled', startsAt: a.startsAt, endsAt: a.endsAt },
    $unset: { holdExpiresAt: 1, paymentFailedAt: 1 },
    $push: {
      events: event(outcome === 'revived' ? 'confirmed_late' : 'confirmed', 'system', 'Payment verified'),
    },
  });
  if (confirmed) {
    await notifyLater(confirmed, (n) => teleconsultNotify.confirmed(confirmed, n));
    return;
  }
  // Cancelled at the very moment the payment came in: free the slot and give the money back.
  const now = await findRaw(c._id.toString());
  if (now.status === 'cancelled' && !wasConfirmed(now)) {
    await appointmentService.transitionVideo(appointmentId, ['booked'], 'cancelled', {
      ...(now.cancelReason && { cancelReason: now.cancelReason }),
    });
    await refundLatePayment(now);
  }
}

onVideoPaid(handleVideoPaid);

/** A failed attempt: the slot stays held a few minutes more, so the patient can try again. */
onVideoPaymentFailed(async (appointmentId) => {
  await ConsultationModel.updateOne(
    { appointmentId: oid(appointmentId), status: { $in: ['awaiting_payment', 'expired'] } },
    { $set: { paymentFailedAt: new Date() }, $push: { events: event('payment_failed', 'system') } },
  ).exec();
  await ConsultationModel.updateOne(
    { appointmentId: oid(appointmentId), status: 'awaiting_payment' },
    { $min: { holdExpiresAt: retryHoldUntil() } },
  ).exec();
});

// --- Drafts whose time ran out ---------------------------------------------------------------

/** Never paid, and the time to pay is over. With a refund it isn't a draft: money moved. */
const EXPIRED_DRAFT = {
  status: 'expired' as const,
  refund: { $exists: false },
  discardedAt: { $exists: false },
};

/**
 * Puts an expired draft away. A payment that still comes in for it is refunded instead of reviving
 * the old time, since the patient has moved on. Nothing happens if it was paid or discarded meanwhile.
 */
async function discardDraft(c: Consultation) {
  const discarded = await ConsultationModel.updateOne(
    { _id: c._id, ...EXPIRED_DRAFT },
    { $set: { discardedAt: new Date() }, $push: { events: event('discarded', 'patient') } },
  ).exec();
  if (discarded.modifiedCount)
    await appointmentService.transitionVideo(c.appointmentId.toString(), ['cancelled'], 'cancelled', {
      cancelReason: 'Not paid in time, discarded by the patient',
    });
}

// --- The service ---------------------------------------------------------------------------

export const teleconsultService = {
  /** The consultations holding these appointments: consultation id by appointment id. */
  async idsByAppointment(appointmentIds: string[]) {
    if (!appointmentIds.length) return new Map<string, string>();
    const found = await ConsultationModel.find(
      { appointmentId: { $in: appointmentIds } },
      { appointmentId: 1 },
    )
      .lean<Pick<Consultation, '_id' | 'appointmentId'>[]>()
      .exec();
    return new Map(found.map((c) => [c.appointmentId.toString(), c._id.toString()]));
  },

  iceServers,

  /** Patient: books a video consultation (held while they pay, or confirmed at once if free). */
  async book(input: BookConsultationInput, actor: AuthUser): Promise<ConsultationDto> {
    const policy = await teleconsultSettingsService.policy();
    if (!policy.enabled) throw AppError.badRequest('Video consultations are not available right now');
    const viewer: Viewer = { kind: 'patient', actor, canManage: false };
    await this.sweepPatient(actor.id, policy);

    // A retried request (double tap, network retry) gets the booking it already made.
    const startsAt = hospitalDateTime(input.date, input.time);
    const existing = await ConsultationModel.findOne({
      patientId: oid(actor.id),
      doctorId: oid(input.doctorId),
      startsAt,
      status: { $in: ['awaiting_payment', 'scheduled'] },
    })
      .lean<Consultation>()
      .exec();
    // "Pick another slot" after the time ran out: this booking takes the old one's place.
    const replaced = input.replacesId
      ? await ConsultationModel.findOne({
          _id: oid(input.replacesId),
          patientId: oid(actor.id),
          ...EXPIRED_DRAFT,
        })
          .lean<Consultation>()
          .exec()
      : null;
    if (existing) {
      if (replaced) await discardDraft(replaced);
      return toDto(existing, viewer, policy);
    }

    const holds = await ConsultationModel.countDocuments({
      patientId: oid(actor.id),
      status: 'awaiting_payment',
    }).exec();
    if (holds >= MAX_OPEN_HOLDS)
      throw AppError.conflict(
        'Pay for or cancel your unpaid video consultation booking before booking another',
      );

    const a = await appointmentService.bookVideo(
      {
        patientId: actor.id,
        doctorId: input.doctorId,
        date: input.date,
        time: input.time,
        ...(input.familyMemberId && { familyMemberId: input.familyMemberId }),
        intake: input.intake,
        membership: input.membership,
      },
      { holdMinutes: policy.paymentHoldMinutes, noticeMinutes: policy.minNoticeMinutes },
    );
    const free = a.status === 'booked';
    let created: Consultation;
    try {
      const doc = await ConsultationModel.create({
        appointmentId: a._id,
        patientId: oid(actor.id),
        doctorId: oid(input.doctorId),
        status: free ? 'scheduled' : 'awaiting_payment',
        startsAt: a.startsAt,
        endsAt: a.endsAt,
        ...(a.holdExpiresAt && { holdExpiresAt: a.holdExpiresAt }),
        symptoms: input.symptoms,
        ...(input.concerns && { concerns: input.concerns }),
        ...(replaced && { attachments: replaced.attachments }),
        // Not "booked" until the payment is verified.
        events: [
          free
            ? event('booked', 'patient', 'Free consultation (membership)')
            : event('payment_pending', 'patient', `Slot held for ${policy.paymentHoldMinutes} minutes`),
        ],
      });
      created = doc.toObject() as Consultation;
    } catch (err) {
      // Never leave a slot held by a booking the patient can't see.
      await appointmentService.transitionVideo(a._id.toString(), ['pending_payment', 'booked'], 'cancelled', {
        cancelReason: 'Booking failed',
      });
      throw err;
    }
    if (replaced) await discardDraft(replaced);
    if (free) await notifyLater(created, (n) => teleconsultNotify.confirmed(created, n));
    return toDto(created, viewer, policy);
  },

  /** Patient: puts away their own unpaid booking whose time ran out. Safe to repeat. */
  async discard(id: string, actor: AuthUser) {
    const c = await load(id);
    if ((await viewerOf(c, actor)).kind !== 'patient') throw AppError.notFound('Consultation not found');
    if (c.status !== 'expired' || c.refund)
      throw AppError.badRequest('Only an unpaid booking whose time is up can be discarded');
    await discardDraft(c);
    return { discarded: true };
  },

  async getById(id: string, actor: AuthUser) {
    const policy = await teleconsultSettingsService.policy();
    const c = await load(id, policy);
    return toDto(c, await viewerOf(c, actor), policy);
  },

  /** Patient: their consultations, upcoming (soonest first), completed, or cancelled and missed (latest first). */
  async listMine(patientId: string, { page, limit, scope }: MyConsultationsQuery, actor: AuthUser) {
    const policy = await teleconsultSettingsService.policy();
    await this.sweepPatient(patientId, policy);
    const recent = new Date(Date.now() - EXPIRED_DRAFT_HOURS * 60 * 60_000);
    // A draft whose time ran out stays on top for a day ("time is up, pick another slot"), then goes:
    // it never becomes history, unless money moved (a late payment, refunded).
    const completed = { status: 'completed' as const };
    const cancelled = [
      { status: { $in: FINAL_STATUSES.filter((s) => s !== 'expired' && s !== 'completed') } },
      { status: 'expired' as const, refund: { $exists: true } },
    ];
    const filter = {
      patientId: oid(patientId),
      $or: {
        upcoming: [{ status: { $in: OPEN_STATUSES } }, { ...EXPIRED_DRAFT, holdExpiresAt: { $gt: recent } }],
        completed: [completed],
        cancelled,
        past: [completed, ...cancelled],
      }[scope],
    };
    const [items, total] = await Promise.all([
      ConsultationModel.find(filter)
        .sort({ startsAt: scope === 'upcoming' ? 1 : -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<Consultation[]>()
        .exec(),
      ConsultationModel.countDocuments(filter).exec(),
    ]);
    const viewer: Viewer = { kind: 'patient', actor, canManage: false };
    const related = await loadRelated(items, false);
    return {
      items: await Promise.all(items.map((c) => toDto(c, viewer, policy, undefined, related))),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  /**
   * Admin panel. Staff with teleconsult.view see every consultation; a doctor (teleconsult.conduct
   * only) sees their own.
   */
  async list(
    { page, limit, status, doctorId, appointmentId, date, refund: refundState }: ListConsultationsQuery,
    actor: AuthUser,
  ) {
    const [policy, ownDoctor] = await Promise.all([
      teleconsultSettingsService.policy(),
      linkedDoctorId(actor),
    ]);
    const seesAll = hasPermissions(actor, ['teleconsult.view']);
    if (!seesAll && !ownDoctor)
      throw AppError.forbidden('Your account is not linked to a doctor: ask an admin to link it');
    // Run-out holds first, so the status filter and the totals are right even if the worker is behind.
    await this.expireHolds(policy, seesAll ? undefined : ownDoctor!);
    const range = date ? hospitalDayRange(date) : undefined;
    const filter: Record<string, unknown> = {
      ...(status && { status }),
      ...(appointmentId && { appointmentId: oid(appointmentId) }),
      ...(seesAll ? doctorId && { doctorId: oid(doctorId) } : { doctorId: oid(ownDoctor!) }),
      ...(range && { startsAt: { $gte: range.start, $lt: range.end } }),
      ...(refundState && { 'refund.status': refundState }),
    };
    const [rows, total] = await Promise.all([
      ConsultationModel.find(filter)
        .sort({ startsAt: date || status ? 1 : -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<Consultation[]>()
        .exec(),
      ConsultationModel.countDocuments(filter).exec(),
    ]);
    // First what is due (it can change the appointments), then everything the page shows, in one go.
    const current = await Promise.all(rows.map((row) => reconcile(row, policy)));
    const related = await loadRelated(current, true);
    const items = await Promise.all(
      current.map(async (c) => toDto(c, await viewerOf(c, actor, ownDoctor), policy, undefined, related)),
    );
    return { items, meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** The doctor profile the signed-in staff account runs consultations as. */
  async myDoctor(actor: AuthUser) {
    const id = await linkedDoctorId(actor);
    const doctor = id ? await doctorService.getById(id) : null;
    return { doctor: doctor ? { id: doctor.id, name: doctor.name } : null };
  },

  /** Doctor / staff: the same person's earlier consultations, with their diagnoses. */
  async history(id: string, actor: AuthUser) {
    const c = await findRaw(id);
    const viewer = await viewerOf(c, actor);
    if (viewer.kind === 'patient') throw AppError.notFound('Consultation not found');
    const current = await appointmentService.getRecord(c.appointmentId.toString());
    const memberId = current.forPerson?.memberId?.toString();
    const others = await ConsultationModel.find({
      patientId: c.patientId,
      _id: { $ne: c._id },
      startsAt: { $lt: c.startsAt },
    })
      .sort({ startsAt: -1 })
      .limit(30)
      .lean<Consultation[]>()
      .exec();
    const prescriptions = await PrescriptionModel.find({ consultationId: { $in: others.map((o) => o._id) } })
      .lean()
      .exec();
    const rows = await Promise.all(
      others.map(async (o) => {
        const a = await appointmentService.getRecord(o.appointmentId.toString()).catch(() => null);
        if (!a || a.forPerson?.memberId?.toString() !== memberId) return null; // someone else in the family
        return {
          consultationId: o._id.toString(),
          date: a.date,
          doctor: appointmentService.toDto(a).doctor,
          status: o.status,
          symptoms: o.symptoms,
          ...(() => {
            const p = prescriptions.find((x) => x.consultationId.toString() === o._id.toString());
            return p ? { diagnosis: p.diagnosis } : {};
          })(),
        };
      }),
    );
    return { items: rows.filter((r) => r !== null) };
  },

  // --- Patient files ---------------------------------------------------------------------

  async addAttachment(
    id: string,
    file: { buffer: Buffer; originalname: string } | undefined,
    actor: AuthUser,
  ) {
    if (!file) throw AppError.badRequest('Attach a file');
    const policy = await teleconsultSettingsService.policy();
    const c = await load(id, policy);
    const viewer = await viewerOf(c, actor);
    if (viewer.kind !== 'patient') throw AppError.forbidden('Only the patient can upload documents');
    if (!ATTACHABLE_STATUSES.includes(c.status))
      throw AppError.badRequest('Documents can no longer be added to this consultation');
    if (c.attachments.length >= MAX_ATTACHMENTS)
      throw AppError.badRequest(`You can upload up to ${MAX_ATTACHMENTS} documents`);
    const kind = ALLOWED_FILES.find((k) => k.magic.every((byte, i) => file.buffer[i] === byte));
    if (!kind) throw AppError.badRequest('Upload a PDF, JPG or PNG file');

    const stored = await storage.save(file.buffer, { folder: 'consultations', extension: kind.extension });
    const updated = await ConsultationModel.findOneAndUpdate(
      // The size check and the push happen together, so two uploads at once can't exceed the limit.
      {
        _id: c._id,
        status: { $in: ATTACHABLE_STATUSES },
        [`attachments.${MAX_ATTACHMENTS - 1}`]: { $exists: false },
      },
      {
        $push: {
          attachments: {
            fileName: cleanFileName(file.originalname, kind.extension),
            mimeType: kind.mimeType,
            size: file.buffer.length,
            storageKey: stored.key,
            provider: stored.provider,
          },
        },
      },
      { returnDocument: 'after' },
    )
      .lean<Consultation>()
      .exec();
    if (!updated) {
      await storage.remove(stored).catch(() => undefined);
      throw AppError.conflict(`You can upload up to ${MAX_ATTACHMENTS} documents`);
    }
    return toDto(updated, viewer, policy);
  },

  async removeAttachment(id: string, attachmentId: string, actor: AuthUser) {
    const policy = await teleconsultSettingsService.policy();
    const c = await load(id, policy);
    const viewer = await viewerOf(c, actor);
    if (viewer.kind !== 'patient') throw AppError.forbidden('Only the patient can remove their documents');
    if (!ATTACHABLE_STATUSES.includes(c.status))
      throw AppError.badRequest('Documents can no longer be changed on this consultation');
    const file = c.attachments.find((f) => f._id.toString() === attachmentId);
    if (!file) throw AppError.notFound('Document not found');
    const updated = await ConsultationModel.findByIdAndUpdate(
      c._id,
      { $pull: { attachments: { _id: file._id } } },
      { returnDocument: 'after' },
    )
      .lean<Consultation>()
      .exec();
    await storage.remove({ key: file.storageKey, provider: file.provider }).catch(() => undefined);
    return toDto(updated!, viewer, policy);
  },

  /** A short-lived download link: for the patient, their doctor and staff. */
  async attachmentLink(id: string, attachmentId: string, actor: AuthUser, apiBaseUrl: string) {
    const c = await findRaw(id);
    await viewerOf(c, actor);
    const file = c.attachments.find((f) => f._id.toString() === attachmentId);
    if (!file) throw AppError.notFound('Document not found');
    return storage.downloadLink({ key: file.storageKey, provider: file.provider }, file.fileName, apiBaseUrl);
  },

  // --- The room ---------------------------------------------------------------------------

  /** Patient or doctor enters the room (after the device check). */
  async join(id: string, actor: AuthUser, input: JoinRoomInput): Promise<JoinRoomDto> {
    const policy = await teleconsultSettingsService.policy();
    // Joining races the other side's heartbeats (and a quick double click or reload of our own):
    // when the status moved between reading and writing, read again and redo it.
    for (let attempt = 1; ; attempt++) {
      const joined = await teleconsultService.tryJoin(id, actor, input, policy);
      if (joined) return joined;
      if (attempt >= 3) throw AppError.conflict('The consultation changed meanwhile, please try again');
    }
  },

  /** One attempt at joining; null when the consultation changed meanwhile. */
  async tryJoin(
    id: string,
    actor: AuthUser,
    input: JoinRoomInput,
    policy: TeleconsultPolicy,
  ): Promise<JoinRoomDto | null> {
    const now = new Date();
    const c = await load(id, policy);
    const who = participantOf(await viewerOf(c, actor));
    const problem = joinProblem(c, who, now, policy);
    if (problem) throw AppError.badRequest(problem);

    const next = statusAfterJoin(c, who, now);
    const firstJoin = !(who === 'patient' ? c.patientJoinedAt : c.doctorJoinedAt);
    const device =
      input.camera === undefined && input.microphone === undefined
        ? undefined
        : `camera ${input.camera === false ? 'off' : 'on'}, microphone ${input.microphone === false ? 'off' : 'on'}`;
    const updated = await transition(c._id, [c.status], {
      $set: {
        status: next,
        [`${who}LastSeenAt`]: now,
        ...(firstJoin && { [`${who}JoinedAt`]: now }),
        ...(next === 'in_progress' && !c.startedAt && { startedAt: now }),
        ...(c.status === 'doctor_unavailable' && next === 'in_progress' && { freeReschedule: false }),
      },
      ...(c.status === 'doctor_unavailable' &&
        next === 'in_progress' && { $unset: { unavailableReason: 1 } }),
      $push: { events: event(firstJoin ? 'joined' : 'rejoined', who, device) },
    });
    if (!updated) return null;

    if (who === 'patient' && next === 'waiting' && c.status === 'scheduled')
      await notifyLater(updated, (n) => teleconsultNotify.patientWaiting(updated, n));
    // Tell the other side someone (re)entered, so the call is (re)negotiated.
    const lastSeq = updated.signalSeq;
    await postSignal(updated, who, 'ready');
    return {
      ...(await roomState(updated, who, lastSeq, now)),
      iceServers: iceServers(),
      pollIntervalMs: POLL_INTERVAL_MS,
    };
  },

  /** Presence heartbeat plus new signalling messages; also starts the call once both are present. */
  async poll(id: string, actor: AuthUser, { after }: PollRoomInput): Promise<RoomStateDto> {
    const policy = await teleconsultSettingsService.policy();
    const now = new Date();
    const c = await load(id, policy);
    const who = participantOf(await viewerOf(c, actor));
    if (!(who === 'patient' ? c.patientJoinedAt : c.doctorJoinedAt))
      throw AppError.badRequest('Join the consultation first');
    if (FINAL_STATUSES.includes(c.status)) return roomState(c, who, after, now);

    const otherOnline = isOnline(who === 'patient' ? c.doctorLastSeenAt : c.patientLastSeenAt, now);
    const startsNow =
      otherOnline &&
      (c.status === 'waiting' ||
        c.status === 'scheduled' ||
        (c.status === 'doctor_unavailable' && who === 'doctor'));
    const updated =
      (await transition(c._id, [c.status], {
        $set: {
          [`${who}LastSeenAt`]: now,
          ...(startsNow && { status: 'in_progress', ...(!c.startedAt && { startedAt: now }) }),
        },
      })) ?? (await findRaw(id));
    return roomState(updated, who, after, now);
  },

  async signal(id: string, actor: AuthUser, { type, payload }: SendSignalInput) {
    const c = await findRaw(id);
    const who = participantOf(await viewerOf(c, actor));
    if (!(who === 'patient' ? c.patientJoinedAt : c.doctorJoinedAt))
      throw AppError.badRequest('Join the consultation first');
    if (FINAL_STATUSES.includes(c.status) && type !== 'hangup')
      throw AppError.badRequest('This consultation has ended');
    if ((type === 'offer' || type === 'answer' || type === 'candidate') && c.status !== 'in_progress')
      throw AppError.conflict('The call has not started yet');
    return { seq: await postSignal(c, who, type, payload) };
  },

  /** Leaves the room (the call can be rejoined until the doctor completes it). */
  async leave(id: string, actor: AuthUser) {
    const c = await findRaw(id);
    const who = participantOf(await viewerOf(c, actor));
    if (!(who === 'patient' ? c.patientJoinedAt : c.doctorJoinedAt)) return { left: true };
    await ConsultationModel.updateOne(
      { _id: c._id },
      { $set: { [`${who}LastSeenAt`]: null }, $push: { events: event('left', who) } },
    ).exec();
    await postSignal(c, who, 'hangup');
    return { left: true };
  },

  // --- Doctor ------------------------------------------------------------------------------

  async complete(id: string, actor: AuthUser, { notes }: CompleteConsultationInput) {
    const policy = await teleconsultSettingsService.policy();
    const c = await load(id, policy);
    const viewer = await viewerOf(c, actor);
    if (viewer.kind !== 'doctor') throw AppError.forbidden('Only the consulting doctor can complete it');
    if (c.status === 'completed') throw AppError.conflict('This consultation is already completed');
    if (c.status !== 'in_progress')
      throw AppError.badRequest(
        'The consultation can be completed once both you and the patient have joined',
      );
    const now = new Date();
    const done = await transition(c._id, ['in_progress'], {
      $set: {
        status: 'completed',
        completedAt: now,
        doctorLastSeenAt: null,
        ...(notes && { doctorNotes: notes }),
      },
      $push: { events: event('completed', 'doctor') },
    });
    if (!done) throw AppError.conflict('The consultation changed meanwhile, please try again');
    await appointmentService.transitionVideo(
      c.appointmentId.toString(),
      ['booked', 'checked_in'],
      'completed',
    );
    await postSignal(done, 'doctor', 'hangup');
    const hasPrescription = Boolean(await PrescriptionModel.exists({ consultationId: c._id }));
    await notifyLater(done, (n) => teleconsultNotify.completed(done, n, hasPrescription));
    return toDto(done, viewer, policy);
  },

  /** The doctor (or staff with teleconsult.manage) can't take it: the patient gets free options. */
  async markDoctorUnavailable(id: string, actor: AuthUser, { reason }: DoctorUnavailableInput) {
    const policy = await teleconsultSettingsService.policy();
    const c = await load(id, policy);
    const viewer = await viewerOf(c, actor);
    if (viewer.kind === 'patient' || (viewer.kind === 'staff' && !viewer.canManage))
      throw AppError.forbidden("Your role doesn't have permission to do this");
    if (c.status !== 'scheduled' && c.status !== 'waiting')
      throw AppError.badRequest(`A ${c.status.replace('_', ' ')} consultation can't be marked unavailable`);
    const updated = await transition(c._id, ['scheduled', 'waiting'], {
      $set: { status: 'doctor_unavailable', unavailableReason: reason, freeReschedule: true },
      $push: { events: event('doctor_unavailable', viewer.kind === 'doctor' ? 'doctor' : 'staff', reason) },
    });
    if (!updated) throw AppError.conflict('The consultation changed meanwhile, please try again');
    await notifyLater(updated, (n) => teleconsultNotify.doctorUnavailable(updated, n, reason));
    return toDto(updated, viewer, policy);
  },

  // --- Cancel, reschedule, refunds ---------------------------------------------------------

  async cancel(id: string, actor: AuthUser, { reason, refundPercent }: CancelConsultationInput) {
    const policy = await teleconsultSettingsService.policy();
    const c = await load(id, policy);
    const viewer = await viewerOf(c, actor);
    if (viewer.kind !== 'patient' && !viewer.canManage)
      throw AppError.forbidden('Only the patient or the hospital can cancel a consultation');
    const by = viewer.kind === 'patient' ? 'patient' : 'staff';
    if (by === 'patient' && refundPercent !== undefined)
      throw AppError.badRequest('The refund follows the hospital policy');
    const decision = cancelDecision(c, by, new Date(), policy, refundPercent ?? 100);
    if (!decision.allowed) throw AppError.badRequest(decision.reason!);

    const text = reason ?? (by === 'patient' ? 'Cancelled by the patient' : 'Cancelled by the hospital');
    let cancelled = await transition(c._id, [c.status], {
      $set: {
        status: 'cancelled',
        cancelReason: text,
        cancelledBy: by,
        patientLastSeenAt: null,
        doctorLastSeenAt: null,
      },
      $push: { events: event('cancelled', by, text) },
    });
    if (!cancelled) throw AppError.conflict('The consultation changed meanwhile, please try again');
    await appointmentService.transitionVideo(
      c.appointmentId.toString(),
      ['pending_payment', 'booked', 'checked_in'],
      'cancelled',
      { cancelReason: text },
    );
    if (c.status === 'in_progress' || c.status === 'waiting') {
      await postSignal(cancelled, 'doctor', 'hangup');
      await postSignal(cancelled, 'patient', 'hangup');
    }
    cancelled = await refund(cancelled, decision.percent, `Cancelled: ${text}`);
    const final = cancelled;
    if (c.status !== 'awaiting_payment')
      await notifyLater(final, (n) => teleconsultNotify.cancelled(final, n, by));
    return toDto(final, viewer, policy);
  },

  /** Account deleted: a consultation still to come is over too (its appointment is cancelled already). */
  async closeForDeletedAccount(appointmentId: string, reason: string) {
    await ConsultationModel.updateOne(
      {
        appointmentId: oid(appointmentId),
        status: { $in: ['awaiting_payment', 'scheduled', 'waiting', 'doctor_unavailable'] },
      },
      {
        $set: { status: 'cancelled', cancelReason: reason, cancelledBy: 'patient' },
        $push: { events: event('cancelled', 'patient', reason) },
      },
    ).exec();
  },

  async reschedule(id: string, actor: AuthUser, slot: RescheduleConsultationInput) {
    const policy = await teleconsultSettingsService.policy();
    const c = await load(id, policy);
    const viewer = await viewerOf(c, actor);
    if (viewer.kind !== 'patient' && !viewer.canManage)
      throw AppError.forbidden('Only the patient or the hospital can move a consultation');
    const by = viewer.kind === 'patient' ? 'patient' : 'staff';
    const a = await appointmentService.getRecord(c.appointmentId.toString());
    const decision = rescheduleDecision(
      c,
      by,
      a.rescheduleCount ?? 0,
      MAX_PATIENT_RESCHEDULES,
      new Date(),
      policy,
    );
    if (!decision.allowed) throw AppError.badRequest(decision.reason!);

    const from: AppointmentStatus[] = c.status === 'missed' ? ['no_show'] : ['booked', 'checked_in'];
    const moved = await appointmentService.moveVideo(c.appointmentId.toString(), slot, {
      from,
      countReschedule: decision.counts,
      // The hospital may agree a closer time with the patient.
      noticeMinutes: by === 'patient' ? policy.minNoticeMinutes : 0,
    });
    const updated = await transition(c._id, [c.status], {
      $set: {
        status: 'scheduled',
        startsAt: moved.startsAt,
        endsAt: moved.endsAt,
        freeReschedule: false,
        patientLastSeenAt: null,
        doctorLastSeenAt: null,
      },
      $unset: {
        patientJoinedAt: 1,
        doctorJoinedAt: 1,
        startedAt: 1,
        reminderSentAt: 1,
        unavailableReason: 1,
      },
      $push: { events: event('rescheduled', by, `From ${c.startsAt.toISOString()}`) },
    });
    if (!updated) {
      logger.error({ consultationId: id }, 'Appointment moved but the consultation changed meanwhile');
      throw AppError.conflict('The consultation changed meanwhile, please try again');
    }
    await notifyLater(updated, (n) => teleconsultNotify.rescheduled(updated, n));
    return toDto(updated, viewer, policy);
  },

  /** Staff: sends a failed refund again. */
  async retryRefund(id: string, actor: AuthUser) {
    const policy = await teleconsultSettingsService.policy();
    const c = await findRaw(id);
    const viewer = await viewerOf(c, actor);
    if (c.refund?.status !== 'failed') throw AppError.badRequest('There is no failed refund to retry');
    const updated = await executeRefund(c._id);
    return toDto(updated!, viewer, policy);
  },

  /** Staff: a refund taken at the counter was handed back to the patient. */
  async confirmManualRefund(id: string, actor: AuthUser) {
    const policy = await teleconsultSettingsService.policy();
    const c = await findRaw(id);
    const viewer = await viewerOf(c, actor);
    const updated = await ConsultationModel.findOneAndUpdate(
      { _id: c._id, 'refund.status': 'manual' },
      { $set: { 'refund.status': 'processed', 'refund.processedAt': new Date() } },
      { returnDocument: 'after' },
    )
      .lean<Consultation>()
      .exec();
    if (!updated) throw AppError.badRequest('There is no refund waiting to be handed back');
    if (c.refund && c.refund.percent >= 100)
      await appointmentService.setPaymentStatus(c.appointmentId.toString(), 'refunded');
    return toDto(updated, viewer, policy);
  },

  // --- The clock ---------------------------------------------------------------------------

  /** Applies what is due to one patient's consultations (before listing or booking). */
  async sweepPatient(patientId: string, policy: TeleconsultPolicy) {
    const rows = await ConsultationModel.find({
      patientId: oid(patientId),
      status: { $in: ['awaiting_payment', 'scheduled', 'waiting'] },
    })
      .lean<Consultation[]>()
      .exec();
    for (const row of rows) await reconcile(row, policy);
  },

  /** Expires bookings whose payment hold has run out (one doctor's, or all). */
  async expireHolds(policy: TeleconsultPolicy, doctorId?: string, now = new Date()) {
    const rows = await ConsultationModel.find({
      status: 'awaiting_payment',
      holdExpiresAt: { $lte: now },
      ...(doctorId && { doctorId: oid(doctorId) }),
    })
      .limit(100)
      .lean<Consultation[]>()
      .exec();
    for (const row of rows) await reconcile(row, policy, now);
  },

  /**
   * Run every minute by the worker: releases unpaid holds, sends reminders, and closes
   * consultations whose patient or doctor never came. Safe to run concurrently (every change is
   * a conditional update). Returns how many of each it did.
   */
  async sweep(now = new Date()) {
    const policy = await teleconsultSettingsService.policy();
    const minutes = (m: number) => m * 60_000;
    const rows = await ConsultationModel.find({
      $or: [
        { status: 'awaiting_payment', holdExpiresAt: { $lte: now } },
        {
          status: 'scheduled',
          reminderSentAt: { $exists: false },
          startsAt: { $gt: now, $lte: new Date(now.getTime() + minutes(policy.reminderMinutesBefore)) },
        },
        {
          status: 'waiting',
          startsAt: { $lte: new Date(now.getTime() - minutes(policy.graceMinutes)) },
        },
        {
          status: 'scheduled',
          patientJoinedAt: { $exists: false },
          endsAt: { $lte: new Date(now.getTime() - minutes(policy.graceMinutes)) },
        },
      ],
    })
      .limit(500)
      .lean<Consultation[]>()
      .exec();
    const counts: Record<string, number> = {};
    for (const row of rows) {
      const action = dueAction(row, now, policy);
      if (!action) continue;
      const after = await reconcile(row, policy, now);
      if (after.status !== row.status || after.reminderSentAt !== row.reminderSentAt)
        counts[action] = (counts[action] ?? 0) + 1;
    }
    return counts;
  },

  /** For prescriptions: the consultation and who is asking. */
  async forPrescription(id: string, actor: AuthUser) {
    const c = await findRaw(id);
    return { consultation: c, viewer: await viewerOf(c, actor) };
  },

  namesOf,
  notifyLater,
};
