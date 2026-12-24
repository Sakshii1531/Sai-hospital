import { randomBytes } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { formatHospitalDate } from '../../core/time/hospital-time.js';
import { crudRepository } from '../../infra/crud-repository.js';
import { inboxService, notifyStaff } from '../inbox/index.js';
import { paymentService, registerPayable } from '../payments/index.js';
import { userService } from '../users/index.js';
import { benefitCount, normalizeBenefits } from './benefits.js';
import { MembershipModel, type Membership } from './membership.model.js';
import { usageOf } from './membership.usage.js';
import type {
  CancelMembershipInput,
  ListMembershipsQuery,
  MembershipDetailsDto,
  MembershipDto,
  MembershipCheckDto,
  MembershipChoice,
  MemberVerificationDto,
  PurchaseMembershipInput,
  SellMembershipInput,
} from './membership.validators.js';
import { membershipPlanService } from './membership-plan.service.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };
const oid = (id: string) => id as unknown as Types.ObjectId;
/** The id, whether the reference was populated or not. */
const idOf = (ref: Ref) => (ref instanceof Types.ObjectId ? ref : ref._id);

const DAY_MS = 86_400_000;
/** How many days before a membership ends its member is reminded to renew. */
export const RENEWAL_REMINDER_DAYS = 7;
const PATIENT_LINK = '/my-membership';

const repository = {
  ...crudRepository(MembershipModel, {
    populate: [
      { path: 'patientId', select: 'name email phone' },
      { path: 'planId', select: 'name' },
    ],
  }),
};

/** Active and within its dates: the only state in which benefits apply. */
const activeFilter = (now = new Date()) => ({
  status: 'active' as const,
  startsAt: { $lte: now },
  endsAt: { $gt: now },
});

/** Paid and not over yet: the running membership and a renewal waiting after it. */
const notEndedFilter = (now = new Date()) => ({ status: 'active' as const, endsAt: { $gt: now } });

export function displayStatus(m: Membership, now = new Date()): MembershipDto['status'] {
  if (m.status !== 'active') return m.status;
  if (m.endsAt && m.endsAt <= now) return 'expired';
  if (m.startsAt && m.startsAt > now) return 'upcoming';
  return 'active';
}

export function toMembershipDto(m: Membership): MembershipDto {
  const patient = m.patientId as Ref;
  const plan = m.planId as Ref;
  return {
    id: m._id.toString(),
    ...(m.memberNo && { memberNo: m.memberNo }),
    patient:
      'name' in patient
        ? {
            id: patient._id.toString(),
            name: patient.name,
            email: patient.email ?? '',
            ...(patient.phone && { phone: patient.phone }),
          }
        : { id: patient.toString(), name: '', email: '' },
    plan: { id: toRef(plan).id, name: m.name },
    price: m.price,
    validityDays: m.validityDays,
    benefits: normalizeBenefits(m.benefits ?? []),
    freeConsultations: m.freeConsultations,
    freeConsultationsLeft: Math.max(0, m.freeConsultations - m.freeConsultationsUsed),
    freeCheckups: m.freeCheckups ?? 0,
    freeCheckupsLeft: Math.max(0, (m.freeCheckups ?? 0) - (m.freeCheckupsUsed ?? 0)),
    status: displayStatus(m),
    ...(m.startsAt && { startsAt: m.startsAt.toISOString() }),
    ...(m.endsAt && { endsAt: m.endsAt.toISOString() }),
    ...(m.renewalOf && { renewalOf: m.renewalOf.toString() }),
    soldBy: m.soldBy,
    ...(m.cancelledAt && { cancelledAt: m.cancelledAt.toISOString() }),
    ...(m.cancelReason && { cancelReason: m.cancelReason }),
    ...(m.refundAmount !== undefined && { refundAmount: m.refundAmount }),
    createdAt: m.createdAt.toISOString(),
  };
}

// ── Member IDs ───────────────────────────────────────────────────────────────

/** No 0/O, 1/I: read out loud and typed in from a card. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const randomPart = (n: number) => [...randomBytes(n)].map((b) => ALPHABET[b % ALPHABET.length]).join('');
const newMemberNo = () => `MEM-${randomPart(4)}-${randomPart(4)}`;

/** The patient's member ID: the one an earlier membership of theirs carries, else a new one. */
async function memberNoFor(patientId: Types.ObjectId): Promise<string> {
  const earlier = await MembershipModel.findOne({ patientId, memberNo: { $exists: true } })
    .select('memberNo')
    .lean<Pick<Membership, 'memberNo'>>()
    .exec();
  if (earlier?.memberNo) return earlier.memberNo;
  for (;;) {
    const memberNo = newMemberNo();
    if (!(await MembershipModel.exists({ memberNo }).exec())) return memberNo;
  }
}

/** Paid memberships from before member IDs existed get theirs when first read. */
async function withMemberNos<T extends Membership>(items: T[]): Promise<T[]> {
  for (const m of items) {
    if (m.memberNo || m.status === 'pending' || (m.status === 'cancelled' && !m.cancelledAt)) continue;
    const patientId = idOf(m.patientId as Ref);
    m.memberNo = await memberNoFor(patientId);
    await MembershipModel.updateMany(
      { patientId, memberNo: { $exists: false }, status: { $ne: 'pending' } },
      { memberNo: m.memberNo },
    ).exec();
  }
  return items;
}

// ── Buying ───────────────────────────────────────────────────────────────────

/**
 * One membership at a time. While one runs, buying again is an early renewal: it starts when the
 * current one ends, so no days are lost. Only one renewal can wait.
 */
async function assertCanBuy(patientId: string) {
  const now = new Date();
  const queued = await MembershipModel.findOne({ patientId, status: 'active', startsAt: { $gt: now } })
    .lean<Membership>()
    .exec();
  if (queued) {
    throw AppError.conflict(
      `A renewal (${queued.name}) is already paid and starts on ${formatHospitalDate(queued.startsAt!)}`,
    );
  }
}

async function createPending(patientId: string, planId: string, soldBy: Membership['soldBy']) {
  const plan = await membershipPlanService.getById(planId, { activeOnly: true });
  // Only one unpaid membership at a time: older unpaid ones are abandoned (a payment that still
  // comes for one of them is refunded, see `worth` below).
  await MembershipModel.updateMany({ patientId, status: 'pending' }, { status: 'cancelled' }).exec();
  return repository.create({
    patientId: oid(patientId),
    planId: oid(plan.id),
    name: plan.name,
    price: plan.price,
    validityDays: plan.validityDays,
    benefits: plan.benefits,
    freeConsultations: benefitCount(plan.benefits, 'free_consultations'),
    freeCheckups: benefitCount(plan.benefits, 'free_health_checkups'),
    status: 'pending',
    soldBy,
  });
}

/**
 * Starts the membership the moment it is paid, or, when another one is still running, the moment
 * that one ends (an early renewal). Gives the member their ID and tells them. Idempotent.
 */
async function activate(id: string) {
  const membership = await MembershipModel.findOne({ _id: id, status: 'pending' }).lean<Membership>().exec();
  if (!membership) return;
  const now = new Date();
  const runningUntil = await MembershipModel.findOne({
    patientId: membership.patientId,
    _id: { $ne: membership._id },
    ...notEndedFilter(now),
  })
    .sort({ endsAt: -1 })
    .lean<Membership>()
    .exec();
  const startsAt = runningUntil?.endsAt ?? now;
  const memberNo = await memberNoFor(membership.patientId);
  const result = await MembershipModel.updateOne(
    { _id: id, status: 'pending' },
    {
      status: 'active',
      startsAt,
      endsAt: new Date(startsAt.getTime() + membership.validityDays * DAY_MS),
      memberNo,
      ...(runningUntil && { renewalOf: runningUntil._id }),
    },
  ).exec();
  if (!result.modifiedCount) return;
  const endsAt = new Date(startsAt.getTime() + membership.validityDays * DAY_MS);
  await inboxService.notify({
    userId: membership.patientId.toString(),
    event: runningUntil ? 'membership.renewed' : 'membership.activated',
    title: runningUntil ? 'Membership renewed' : `Welcome to ${membership.name}`,
    body: runningUntil
      ? `Your ${membership.name} renewal is confirmed. It starts on ${formatHospitalDate(startsAt)}, when your current membership ends, and runs until ${formatHospitalDate(endsAt)}. Member ID: ${memberNo}.`
      : `Your ${membership.name} membership is active until ${formatHospitalDate(endsAt)}. Member ID: ${memberNo}. Your digital membership card is in the app.`,
    pushBody: runningUntil
      ? `Renewal confirmed: from ${formatHospitalDate(startsAt)}.`
      : `${membership.name} is active until ${formatHospitalDate(endsAt)}.`,
    link: PATIENT_LINK,
    refId: id,
    channels: { email: true },
  });
  // Bought in the app (staff selling one at the counter know already).
  if (membership.soldBy === 'patient')
    await notifyStaff({
      permissions: ['memberships.view'],
      event: runningUntil ? 'staff.membership_renewed' : 'staff.membership_bought',
      title: runningUntil ? 'Membership renewed online' : 'New member',
      body: `${memberNo} ${runningUntil ? 'renewed' : 'bought'} the ${membership.name} plan (₹${membership.price.toLocaleString('en-IN')}) in the app, valid ${formatHospitalDate(startsAt)} – ${formatHospitalDate(endsAt)}.`,
      link: `/admin/members?memberNo=${encodeURIComponent(memberNo)}`,
      refId: id,
    });
}

registerPayable('membership', {
  async describe(id) {
    const m = await MembershipModel.findById(id).lean<Membership>().exec();
    if (!m) return null;
    return {
      patientId: m.patientId.toString(),
      amount: m.price,
      description: `Membership · ${m.name}`,
      ...(m.status !== 'pending' && { notPayableReason: 'This membership is not awaiting payment' }),
      settled: m.status === 'active' || m.status === 'expired' || Boolean(m.cancelledAt),
      // Abandoned unpaid: worth nothing, so a late payment goes back. Cancelled by the hospital: the
      // price less the refund it chose. Otherwise the price.
      worth:
        m.status === 'cancelled'
          ? m.cancelledAt
            ? Math.max(0, m.price - (m.refundAmount ?? 0))
            : 0
          : m.price,
    };
  },
  markPaid: activate,
});

// ── Expiry ───────────────────────────────────────────────────────────────────

/** Whether a renewal is waiting to start when `m` ends. */
const hasRenewal = async (m: Membership) =>
  Boolean(
    await MembershipModel.exists({
      patientId: m.patientId,
      _id: { $ne: m._id },
      status: 'active',
      startsAt: { $gte: m.endsAt },
    }).exec(),
  );

/** Marks a reminder as sent; false when another sweep got there first. */
async function claimReminder(m: Membership, kind: 'expiringAt' | 'expiredAt', now: Date, extra = {}) {
  const result = await MembershipModel.updateOne(
    { _id: m._id, [`reminders.${kind}`]: { $exists: false }, ...extra },
    m.reminders ? { $set: { [`reminders.${kind}`]: now } } : { $set: { reminders: { [kind]: now } } },
  ).exec();
  return result.modifiedCount === 1;
}

async function sweep(now = new Date()) {
  let reminded = 0;
  let expired = 0;

  // Ending soon, and nothing booked after it: remind to renew (once).
  const endingSoon = await MembershipModel.find({
    ...activeFilter(now),
    endsAt: { $gt: now, $lte: new Date(now.getTime() + RENEWAL_REMINDER_DAYS * DAY_MS) },
    'reminders.expiringAt': { $exists: false },
  })
    .limit(200)
    .lean<Membership[]>()
    .exec();
  for (const m of endingSoon) {
    if (!(await claimReminder(m, 'expiringAt', now))) continue;
    if (await hasRenewal(m)) continue;
    const days = Math.max(1, Math.ceil((m.endsAt!.getTime() - now.getTime()) / DAY_MS));
    await inboxService.notify({
      userId: m.patientId.toString(),
      event: 'membership.expiring',
      title: 'Your membership ends soon',
      body: `Your ${m.name} membership (${m.memberNo ?? ''}) ends on ${formatHospitalDate(m.endsAt!)}, in ${days} day${days === 1 ? '' : 's'}. Renew now: the new period starts when this one ends, so you lose no days.`,
      pushBody: `${m.name} ends on ${formatHospitalDate(m.endsAt!)}. Renew to keep your benefits.`,
      link: PATIENT_LINK,
      refId: m._id.toString(),
      channels: { email: true },
    });
    reminded += 1;
  }

  // Past its end: expired (benefits already stopped at endsAt; this keeps the record in step).
  const ended = await MembershipModel.find({ status: 'active', endsAt: { $lte: now } })
    .limit(500)
    .lean<Membership[]>()
    .exec();
  for (const m of ended) {
    const moved = await MembershipModel.updateOne(
      { _id: m._id, status: 'active', endsAt: { $lte: now } },
      { status: 'expired' },
    ).exec();
    if (!moved.modifiedCount) continue;
    expired += 1;
    if (!(await claimReminder({ ...m, status: 'expired' }, 'expiredAt', now))) continue;
    if (await hasRenewal(m)) continue;
    await inboxService.notify({
      userId: m.patientId.toString(),
      event: 'membership.expired',
      title: 'Your membership has ended',
      body: `Your ${m.name} membership ended on ${formatHospitalDate(m.endsAt!)}. Its benefits no longer apply to new bookings. Join again any time from the app or at reception.`,
      link: PATIENT_LINK,
      refId: m._id.toString(),
      channels: { email: true },
    });
  }
  return { reminded, expired };
}

/** Every paid membership under a member ID (one person's), newest first. Never one that was not paid. */
async function paidUnder(memberNo: string) {
  const found = await MembershipModel.find({ memberNo, status: { $ne: 'pending' } })
    .sort({ endsAt: -1, createdAt: -1 })
    .lean<Membership[]>()
    .exec();
  return found.filter((m) => m.status !== 'cancelled' || m.cancelledAt); // cancelled before payment: never a member
}

/** The one that counts now: the running one, else a renewal not started yet, else the latest. */
const currentOf = (paid: Membership[], now: Date) =>
  paid.find((m) => displayStatus(m, now) === 'active') ??
  paid.find((m) => displayStatus(m, now) === 'upcoming') ??
  paid[0];

// ── Service ──────────────────────────────────────────────────────────────────

async function loadForStaff(id: string) {
  const m = await repository.findById(id);
  if (!m) throw AppError.notFound('Membership not found');
  return (await withMemberNos([m]))[0]!;
}

export const membershipService = {
  /** Patient chooses a plan; they then pay for it through /payments/checkout (a free one starts at once). */
  async purchase({ planId }: PurchaseMembershipInput, actor: AuthUser) {
    await assertCanBuy(actor.id);
    const pending = await createPending(actor.id, planId, 'patient');
    if (pending.price > 0) return toMembershipDto(pending);
    // A free plan: nothing to pay, so it starts now.
    await activate(pending._id.toString());
    return toMembershipDto((await repository.findById(pending._id.toString()))!);
  },

  /** Front desk sells a plan and records the counter payment, which activates it. */
  async sell({ patientId, planId, method, note }: SellMembershipInput, actor: AuthUser) {
    const patient = await userService.getById(patientId);
    if (patient.role !== 'patient' || !patient.isActive)
      throw AppError.badRequest('Not an active patient account');
    await assertCanBuy(patientId);
    const pending = await createPending(patientId, planId, 'admin');
    if (pending.price > 0) {
      await paymentService.recordCounter(
        { purpose: 'membership', referenceId: pending._id.toString(), method, note },
        actor,
      );
    } else {
      await activate(pending._id.toString());
    }
    return toMembershipDto((await repository.findById(pending._id.toString()))!);
  },

  async listMine(patientId: string) {
    const items = await MembershipModel.find({
      patientId,
      // Unpaid attempts that were dropped are noise; a cancellation by the hospital is not.
      $or: [{ status: { $ne: 'cancelled' } }, { cancelledAt: { $exists: true } }],
    })
      .populate([
        { path: 'patientId', select: 'name email phone' },
        { path: 'planId', select: 'name' },
      ])
      .sort({ createdAt: -1 })
      .limit(20)
      .lean<Membership[]>()
      .exec();
    return (await withMemberNos(items)).map(toMembershipDto);
  },

  async list({ page, limit, status, memberNo, ...filter }: ListMembershipsQuery) {
    const now = new Date();
    const statusFilter =
      status === 'active'
        ? activeFilter(now)
        : status === 'upcoming'
          ? { status: 'active', startsAt: { $gt: now } }
          : status === 'expired'
            ? { $or: [{ status: 'expired' }, { status: 'active', endsAt: { $lte: now } }] }
            : status
              ? { status }
              : {};
    const { items, total } = await repository.list(
      { ...filter, ...statusFilter, ...(memberNo && { memberNo: memberNo.toUpperCase() }) },
      { page, limit },
    );
    return {
      items: (await withMemberNos(items)).map(toMembershipDto),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  /**
   * Anyone with the member ID (the card's QR link): is it valid? The running membership if there is
   * one, else a renewal that has not started, else the latest one. Never a membership that was not paid.
   */
  async verify(memberNo: string): Promise<MemberVerificationDto> {
    const now = new Date();
    const paid = await paidUnder(memberNo);
    const shown = currentOf(paid, now);
    if (!shown) throw AppError.notFound('No membership has this member ID');
    const status = displayStatus(shown, now) as MemberVerificationDto['status'];
    const renewal =
      status === 'active'
        ? paid.find((m) => m !== shown && displayStatus(m, now) === 'upcoming' && m.endsAt)
        : undefined;
    // A cancelled membership stopped counting the day it was cancelled.
    const until = status === 'cancelled' ? (shown.cancelledAt ?? shown.endsAt) : shown.endsAt;
    return {
      memberNo,
      status,
      plan: shown.name,
      ...(shown.startsAt && { validFrom: shown.startsAt.toISOString() }),
      ...(until && { validUntil: until.toISOString() }),
      ...(renewal?.endsAt && { renewedUntil: renewal.endsAt.toISOString() }),
    };
  },

  /** Staff, before cancelling: what the membership has been used for, and what can go back. */
  async details(id: string): Promise<MembershipDetailsDto> {
    const m = await loadForStaff(id);
    const usage = await usageOf(m._id);
    const totalSaved = usage.reduce((sum, u) => sum + u.saved, 0);
    const money = m.status === 'pending' ? null : await paymentService.moneyFor('membership', id);
    const refundable = money
      ? Math.max(0, money.paid - money.refunds.reduce((sum, r) => sum + r.amount, 0))
      : 0;
    return {
      membership: toMembershipDto(m),
      usage,
      freeConsultationsUsed: m.freeConsultationsUsed,
      freeCheckupsUsed: m.freeCheckupsUsed ?? 0,
      totalSaved,
      refundable,
      suggestedRefund: Math.max(0, refundable - totalSaved),
    };
  },

  /**
   * Staff cancel a membership: its benefits stop at once (bookings already made keep their price),
   * and `refundAmount` goes back to the patient: online payments through the gateway, counter
   * payments as a refund for the desk to hand over (Payments › Refunds).
   */
  async cancel(id: string, { reason, refundAmount }: CancelMembershipInput, actor: AuthUser) {
    const m = await loadForStaff(id);
    const now = new Date();
    const status = displayStatus(m, now);
    if (status === 'cancelled') throw AppError.conflict('This membership is already cancelled');
    if (status === 'expired') throw AppError.badRequest('This membership has already ended');
    if (status === 'pending') {
      if (refundAmount > 0) throw AppError.badRequest('Nothing was paid for this membership');
      await MembershipModel.updateOne({ _id: id, status: 'pending' }, { status: 'cancelled' }).exec();
      return toMembershipDto((await repository.findById(id))!);
    }
    if (status === 'active') {
      const renewal = await MembershipModel.findOne({
        patientId: idOf(m.patientId as Ref),
        _id: { $ne: m._id },
        status: 'active',
        startsAt: { $gt: now },
      })
        .lean<Membership>()
        .exec();
      if (renewal)
        throw AppError.badRequest(
          `A renewal starts on ${formatHospitalDate(renewal.startsAt!)}: cancel that one first`,
        );
    }
    const { refundable } = await this.details(id);
    if (refundAmount > refundable)
      throw AppError.badRequest(
        refundable === 0 ? 'Nothing is left to give back' : `At most ₹${refundable} can be given back`,
      );

    const moved = await MembershipModel.updateOne(
      { _id: id, status: 'active' },
      {
        status: 'cancelled',
        cancelledAt: now,
        cancelledBy: oid(actor.id),
        cancelReason: reason,
        refundAmount,
      },
    ).exec();
    if (!moved.modifiedCount)
      throw AppError.conflict('This membership was changed meanwhile, please try again');
    if (refundAmount > 0)
      await paymentService.refundExcess('membership', id, {
        label: `Membership ${m.memberNo ?? m.name}`,
        reason,
      });

    await inboxService.notify({
      userId: idOf(m.patientId as Ref).toString(),
      event: 'membership.cancelled',
      title: 'Membership cancelled',
      body: `Your ${m.name} membership (${m.memberNo}) was cancelled by the hospital. ${
        refundAmount > 0 ? `₹${refundAmount} is being refunded to you.` : 'No refund is due.'
      } Bookings already made keep their price.`,
      link: PATIENT_LINK,
      refId: id,
      channels: { email: true },
    });
    return toMembershipDto((await repository.findById(id))!);
  },

  /** The membership whose benefits apply to this patient right now, if any. */
  activeFor(patientId: string) {
    return MembershipModel.findOne({ patientId, ...activeFilter() })
      .lean<Membership>()
      .exec();
  },

  /** Whether this patient can use this member ID for a booking, and if not, why. */
  async check(memberNo: string, patientId: string, { forFamily = false } = {}): Promise<MembershipCheckDto> {
    const no = (reason: NonNullable<MembershipCheckDto['reason']>, message: string) => ({
      memberNo,
      valid: false,
      reason,
      message,
    });
    const now = new Date();
    const m = currentOf(await paidUnder(memberNo), now);
    if (!m) return no('not_found', 'No membership has this number. Check it against your membership card.');
    // Before its status: that is nobody else's business.
    if (m.patientId.toString() !== patientId)
      return no(
        'mismatch',
        'This membership belongs to a different account, so it can’t be used for this booking.',
      );
    if (forFamily)
      return no('family', 'Membership benefits cover the account holder only, not family members.');
    const status = displayStatus(m, now);
    if (status === 'cancelled') return no('cancelled', 'This membership was cancelled.');
    if (status === 'upcoming')
      return no('upcoming', `This membership starts on ${formatHospitalDate(m.startsAt!)}.`);
    if (status !== 'active')
      return no('expired', `This membership ended${m.endsAt ? ` on ${formatHospitalDate(m.endsAt)}` : ''}.`);
    return {
      memberNo,
      valid: true,
      message: `${m.name} membership, valid until ${formatHospitalDate(m.endsAt!)}`,
      plan: m.name,
      validUntil: m.endsAt!.toISOString(),
    };
  },

  /**
   * The membership a booking (or its quote) is priced with, or null. Benefits belong to the account
   * holder, never their family. A member ID the patient typed must be theirs and valid: it is
   * checked again here, whatever the form said.
   */
  async forBooking(
    patientId: string,
    { forFamily, choice }: { forFamily: boolean; choice?: MembershipChoice },
  ): Promise<Membership | null> {
    if (choice === 'none') return null;
    if (choice) {
      const check = await this.check(choice, patientId, { forFamily });
      if (!check.valid) throw AppError.badRequest(check.message);
    }
    return forFamily ? null : this.activeFor(patientId);
  },

  /** Atomically takes one free consultation; false if none are left. */
  async useFreeConsultation(membershipId: Types.ObjectId) {
    const result = await MembershipModel.updateOne(
      { _id: membershipId, $expr: { $lt: ['$freeConsultationsUsed', '$freeConsultations'] } },
      { $inc: { freeConsultationsUsed: 1 } },
    ).exec();
    return result.modifiedCount === 1;
  },

  /** Gives a free consultation back (appointment cancelled). */
  async releaseFreeConsultation(membershipId: Types.ObjectId) {
    await MembershipModel.updateOne(
      { _id: membershipId, freeConsultationsUsed: { $gt: 0 } },
      { $inc: { freeConsultationsUsed: -1 } },
    ).exec();
  },

  /** Front desk: records one free health check-up as used. */
  async useFreeCheckup(id: string) {
    const result = await MembershipModel.updateOne(
      { _id: id, ...activeFilter(), $expr: { $lt: ['$freeCheckupsUsed', '$freeCheckups'] } },
      { $inc: { freeCheckupsUsed: 1 } },
    ).exec();
    if (result.modifiedCount !== 1) {
      const m = await MembershipModel.findById(id).lean<Membership>().exec();
      if (!m) throw AppError.notFound('Membership not found');
      if (displayStatus(m) !== 'active') throw AppError.badRequest('This membership is not active');
      throw AppError.badRequest('No free health check-ups left on this membership');
    }
    return toMembershipDto((await repository.findById(id))!);
  },

  countActive: () => MembershipModel.countDocuments(activeFilter()).exec(),

  /** Background sweep: renewal reminders, then expiry. */
  sweep,
};
