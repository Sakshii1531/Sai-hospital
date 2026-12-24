import { randomBytes } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { logger } from '../../core/logger.js';
import {
  addHospitalDays,
  formatHospitalDate,
  hospitalDateTime,
  hospitalTimeOf,
  hospitalToday,
} from '../../core/time/hospital-time.js';
import { crudRepository, escapeRegex } from '../../infra/crud-repository.js';
import { storage } from '../../infra/storage.js';
import { branchService } from '../branches/index.js';
import { diagnosticTestService } from '../diagnostics/index.js';
import { familyService, toForMemberDto } from '../family/index.js';
import { inboxService, notifyStaff } from '../inbox/index.js';
import {
  discountFor,
  findBenefit,
  membershipService,
  registerMembershipUsage,
} from '../memberships/index.js';
import { paymentService, prepayHoldUntil, registerPayable } from '../payments/index.js';
import { settingsService } from '../settings/index.js';
import { userService } from '../users/index.js';
import {
  LAB_HOLD_EXPIRED_REASON,
  LabOrderModel,
  LabTicketCounterModel,
  type LabOrder,
  type LabOrderItem,
  type LabOrderStatus,
} from './lab-order.model.js';
import { withoutTest } from './lab-order.pricing.js';
import type {
  CreateLabOrderInput,
  LabOrderDto,
  ListLabOrdersQuery,
  MyLabOrdersQuery,
  UpdateLabOrderStatusInput,
} from './lab-order.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };
const oid = (id: string) => id as unknown as Types.ObjectId;

const MAX_DAYS_AHEAD = 60;
const HOUR = 3_600_000;

/** How far back the front desk finds an order whose sample was never taken. */
const DESK_DAYS_BACK = 30;

const TRANSITIONS: Record<LabOrderStatus, LabOrderStatus[]> = {
  pending_payment: ['cancelled'],
  ordered: ['sample_collected', 'processing', 'cancelled'],
  sample_collected: ['processing', 'report_ready', 'cancelled'],
  processing: ['report_ready', 'cancelled'],
  report_ready: [],
  cancelled: [],
  expired: [],
};

/** Report files we accept, checked by their first bytes, not just the declared type. */
const ALLOWED_FILES = [
  { mimeType: 'application/pdf', extension: '.pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  { mimeType: 'image/jpeg', extension: '.jpg', magic: [0xff, 0xd8, 0xff] },
  { mimeType: 'image/png', extension: '.png', magic: [0x89, 0x50, 0x4e, 0x47] },
];

const populate = [
  { path: 'patientId', select: 'name email phone' },
  { path: 'branchId', select: 'name' },
];
const repository = crudRepository(LabOrderModel, { populate });

/** The tests still to be done. */
export const activeItems = (o: Pick<LabOrder, 'items'>) => o.items.filter((i) => !i.cancelledAt);

/** When a test's report should be ready: known once its sample is taken. */
export const expectedAt = (o: Pick<LabOrder, 'sampleCollectedAt'>, i: LabOrderItem) =>
  o.sampleCollectedAt && i.turnaroundHours !== undefined
    ? new Date(o.sampleCollectedAt.getTime() + i.turnaroundHours * HOUR)
    : undefined;

/** Changes an order only if it is still as `match` says. Null: it changed meanwhile. */
const change = (id: string, match: Record<string, unknown>, update: Record<string, unknown>) =>
  LabOrderModel.findOneAndUpdate({ _id: id, ...match }, update, { returnDocument: 'after' })
    .populate(populate)
    .lean<LabOrder>()
    .exec();

export function toLabOrderDto(o: LabOrder, { forPatient = false } = {}): LabOrderDto {
  const patient = o.patientId as Ref;
  const reportsLocked = forPatient && o.paymentStatus !== 'paid';
  return {
    id: o._id.toString(),
    orderNo: o.orderNo,
    patient:
      'name' in patient
        ? {
            id: patient._id.toString(),
            name: patient.name,
            email: patient.email ?? '',
            ...(patient.phone && { phone: patient.phone }),
          }
        : { id: patient.toString(), name: '', email: '' },
    ...(o.forPerson && { forMember: toForMemberDto(o.forPerson) }),
    ...(o.intake && { intake: o.intake }),
    branch: toRef(o.branchId as Ref),
    items: o.items.map((i) => ({
      testId: i.testId.toString(),
      name: i.name,
      code: i.code,
      category: i.category,
      price: i.price,
      ...(i.sampleType && { sampleType: i.sampleType }),
      ...(i.fastingHours && { fastingHours: i.fastingHours }),
      ...(i.includes?.length && {
        includes: i.includes.map((x) => ({
          name: x.name,
          code: x.code,
          ...(x.sampleType && { sampleType: x.sampleType }),
        })),
      }),
      ...(i.turnaroundHours !== undefined && { turnaroundHours: i.turnaroundHours }),
      ...(o.status !== 'report_ready' &&
        o.status !== 'cancelled' &&
        !i.cancelledAt &&
        expectedAt(o, i) && { reportExpectedAt: expectedAt(o, i)!.toISOString() }),
      ...(i.cancelledAt && { cancelledAt: i.cancelledAt.toISOString() }),
      ...(i.refundAmount !== undefined && { refundAmount: i.refundAmount }),
    })),
    subtotal: o.subtotal,
    discount: o.discount,
    total: o.total,
    date: o.date,
    collectionWindow: o.collectionWindow ?? 'anytime',
    ...((o.status === 'ordered' || o.status === 'pending_payment') &&
      o.validUntil && { validUntil: o.validUntil }),
    ...(o.expiredAt && { expiredAt: o.expiredAt.toISOString() }),
    ...(o.status === 'expired' && o.expiryRefund ? { expiryRefund: o.expiryRefund } : {}),
    status: o.status,
    ...(o.status === 'pending_payment' &&
      o.holdExpiresAt && { holdExpiresAt: o.holdExpiresAt.toISOString() }),
    paymentStatus: o.paymentStatus,
    reports: reportsLocked
      ? []
      : o.reports.map((r) => ({
          id: r._id.toString(),
          fileName: r.fileName,
          mimeType: r.mimeType,
          size: r.size,
          uploadedAt: r.uploadedAt.toISOString(),
        })),
    reportsLocked: reportsLocked && o.reports.length > 0,
    ...(o.notes && { notes: o.notes }),
    ...(o.cancelReason && { cancelReason: o.cancelReason }),
    ...(o.combinedBookingId && { combinedBookingId: o.combinedBookingId.toString() }),
    ...(o.fromHomeCollection && {
      fromHomeCollection: {
        id: o.fromHomeCollection.id.toString(),
        bookingNo: o.fromHomeCollection.bookingNo,
      },
    }),
    ...(o.checkedInAt && { checkedInAt: o.checkedInAt.toISOString() }),
    ...(o.ticketNo && { ticketNo: o.ticketNo }),
    ...(o.ticketDate && { ticketDate: o.ticketDate }),
    ...(o.sampleCollectedAt && { sampleCollectedAt: o.sampleCollectedAt.toISOString() }),
    ...(o.reportReadyAt && { reportReadyAt: o.reportReadyAt.toISOString() }),
    bookedBy: o.bookedBy,
    createdAt: o.createdAt.toISOString(),
  };
}

const ownerId = (o: LabOrder) => {
  const patient = o.patientId as Ref;
  return 'name' in patient ? patient._id.toString() : patient.toString();
};

/** LAB-261204-7KQ2XA */
const newOrderNo = () =>
  `LAB-${hospitalToday().slice(2).replaceAll('-', '')}-${randomBytes(4).toString('hex').slice(0, 6).toUpperCase()}`;

/**
 * App orders whose wait for the online payment ran out (all, or those in `scope`): cancelled.
 * Conditional, so it is safe next to a payment coming in (which may revive one, see markPaid).
 */
async function releaseExpiredHolds(scope: Record<string, unknown> = {}, now = new Date()) {
  const res = await LabOrderModel.updateMany(
    { ...scope, status: 'pending_payment', holdExpiresAt: { $lte: now } },
    { $set: { status: 'cancelled', cancelReason: LAB_HOLD_EXPIRED_REASON } },
  ).exec();
  return res.modifiedCount;
}

/** "07:00" → "7:00 AM", for messages. */
const formatTimeOfDay = (time: string) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

/** Paid for: here, or (moved from a home visit, then worth 0 here) with the home booking. */
const prepaid = (o: LabOrder) => o.paymentStatus === 'paid';

/**
 * Home collection settles the money of orders moved from a home visit (it holds that payment):
 * told when one expires, with the share to refund. Registered by that module (no import cycle).
 */
type HomeCollectionRefundHook = (o: LabOrder, refundPercent: number, reason: string) => Promise<number>;
let homeCollectionRefund: HomeCollectionRefundHook | undefined;

/**
 * Orders whose patient never came for the sample, not even within the validity days after their
 * date: expired. What was paid is kept, apart from the share the admin set to refund on expiry
 * (Settings), and the patient is told. Orders from before validity was stored use today's setting.
 */
async function expireOverdue(scope: Record<string, unknown> = {}, now = new Date()) {
  const today = hospitalToday(now);
  const { validityDays, expiryRefundPercent } = await settingsService.labRules();
  const due = await LabOrderModel.find({
    ...scope,
    status: 'ordered',
    $or: [
      { validUntil: { $lt: today } },
      { validUntil: { $exists: false }, date: { $lt: addHospitalDays(today, -validityDays) } },
    ],
    // Checked in today: in the queue, whatever the date says.
    ticketDate: { $ne: today },
  })
    .select('_id')
    .limit(200)
    .lean<Pick<LabOrder, '_id'>[]>()
    .exec();
  let expired = 0;
  for (const { _id } of due) {
    const order = await LabOrderModel.findOneAndUpdate(
      { _id, status: 'ordered', ticketDate: { $ne: today } },
      { $set: { status: 'expired', expiredAt: now } },
      { returnDocument: 'after' },
    )
      .lean<LabOrder>()
      .exec();
    if (!order) continue;
    expired += 1;
    await settleExpired(order, expiryRefundPercent).catch((err: unknown) =>
      logger.warn({ err, orderId: _id.toString() }, 'Expired lab order: refund or message failed'),
    );
  }
  return expired;
}

/** An order that just expired: its refund (by the hospital's rule), then a message saying so. */
async function settleExpired(order: LabOrder, refundPercent: number) {
  if (!prepaid(order)) return;
  const id = order._id.toString();
  let refund = 0;
  if (refundPercent > 0) {
    if (order.fromHomeCollection) {
      refund =
        (await homeCollectionRefund?.(
          order,
          refundPercent,
          `Lab booking ${order.orderNo} expired unused: ${refundPercent}% refunded`,
        )) ?? 0;
    } else {
      refund = Math.floor((order.total * refundPercent) / 100);
    }
    if (refund > 0) {
      await LabOrderModel.updateOne({ _id: order._id }, { expiryRefund: refund }).exec();
      if (!order.fromHomeCollection)
        await paymentService.refundExcess('lab_order', id, {
          label: `Lab tests · ${order.orderNo}`,
          reason: `Booking expired unused: ${refundPercent}% refunded`,
        });
    }
  }
  const o = await repository.findById(id);
  if (!o) return;
  const who = o.forPerson ? `${o.forPerson.name}'s lab booking` : 'Your lab booking';
  const money =
    refund > 0
      ? `₹${refund} (${refundPercent}% of what was paid) is being refunded to you.`
      : 'As per the hospital policy, the amount paid is not refunded.';
  await inboxService.notify({
    userId: ownerId(o),
    event: 'lab_order.expired',
    title: 'Lab booking expired',
    body:
      `${who} ${o.orderNo} (${activeItems(o)
        .map((i) => i.name)
        .join(', ')}) expired because the sample was not ` +
      `given by ${onDay(o.validUntil ?? o.date)}. ${money} Book the tests again whenever you are ready.`,
    pushBody: `${who} ${o.orderNo} expired unused.`,
    link: patientLink(o),
    refId: id,
    channels: { email: true },
  });
}

/** What the patient gets back if they let a paid booking expire, in words. */
const expiryRule = (percent: number) =>
  percent > 0
    ? `After that it expires and ${percent}% of what you paid is refunded.`
    : 'After that it expires and the amount paid is not refunded.';

/**
 * Paid bookings not used yet get two reminders, once each, during lab hours: the day after a
 * missed visit date ("still valid until …"), and on the last valid day ("last day"). Runs from
 * the background sweep only, so a patient is never messaged twice.
 */
async function remindUnused(now = new Date()) {
  const today = hospitalToday(now);
  const rules = await settingsService.labRules();
  if (hospitalTimeOf(now) < rules.opensAt) return 0;
  const due = await LabOrderModel.find({
    status: 'ordered',
    paymentStatus: 'paid',
    date: { $lt: today },
    validUntil: { $gte: today },
    ticketDate: { $ne: today },
    // Only those whose next reminder is still to be sent, so the limit is never used up by others.
    $or: [
      { validUntil: today, 'reminders.lastDayAt': { $exists: false } },
      { validUntil: { $gt: today }, 'reminders.missedAt': { $exists: false } },
    ],
  })
    .limit(200)
    .lean<LabOrder[]>()
    .exec();
  let sent = 0;
  for (const found of due) {
    const lastDay = found.validUntil === today;
    const kind = lastDay ? 'lastDayAt' : 'missedAt';
    if (found.reminders?.[kind]) continue;
    // Claimed first, so two sweeps at once can't both send it.
    const claimed = await LabOrderModel.updateOne(
      { _id: found._id, status: 'ordered', [`reminders.${kind}`]: { $exists: false } },
      found.reminders ? { $set: { [`reminders.${kind}`]: now } } : { $set: { reminders: { [kind]: now } } },
    ).exec();
    if (!claimed.modifiedCount) continue;
    const o = await repository.findById(found._id.toString());
    if (!o) continue;
    const who = o.forPerson ? `${o.forPerson.name}'s lab booking` : 'Your lab booking';
    const where = `${toRef(o.branchId as Ref).name}, ${formatTimeOfDay(rules.opensAt)}–${formatTimeOfDay(rules.closesAt)}`;
    const fasting =
      o.collectionWindow === 'fasting_morning'
        ? ` Come fasting, before ${formatTimeOfDay(rules.fastingEndsAt)}.`
        : '';
    await inboxService.notify({
      userId: ownerId(o),
      event: lastDay ? 'lab_order.last_day' : 'lab_order.still_valid',
      title: lastDay ? 'Last day for your lab tests' : 'You can still come for your lab tests',
      body: lastDay
        ? `Today is the last day to give the sample for ${who.toLowerCase()} ${o.orderNo} (${where}).${fasting} ${expiryRule(rules.expiryRefundPercent)}`
        : `${who} ${o.orderNo} is still valid until ${onDay(o.validUntil!)}. Visit the lab any day until then (${where}) and show your booking at reception.${fasting} ${expiryRule(rules.expiryRefundPercent)}`,
      pushBody: lastDay
        ? `Today is the last day for ${who.toLowerCase()} ${o.orderNo}.`
        : `${who} ${o.orderNo} is valid until ${onDay(o.validUntil!)}.`,
      link: patientLink(o),
      refId: o._id.toString(),
      channels: { email: true },
    });
    sent += 1;
  }
  return sent;
}

/** Brings orders up to date before they are read: holds ran out, visits never made. */
async function settle(scope: Record<string, unknown> = {}) {
  await releaseExpiredHolds(scope);
  await expireOverdue(scope);
}

const onDay = (date: string) => formatHospitalDate(hospitalDateTime(date, '12:00'));

/** The patient's page for an order: its booking when it came with a doctor visit, else their lab orders. */
const patientLink = (o: LabOrder) =>
  o.combinedBookingId
    ? `/my-bookings/${o.combinedBookingId.toString()}`
    : `/my-reports?order=${o._id.toString()}`;

/** Told once, when the first report of an order is uploaded: in the app, by push and by email. */
async function notifyReportReady(o: LabOrder) {
  const branch = toRef(o.branchId as Ref).name;
  const who = o.forPerson ? `${o.forPerson.name}'s lab report` : 'Your lab report';
  const tests = activeItems(o).map((i) => i.name);
  await inboxService.notify({
    userId: ownerId(o),
    event: 'lab_order.report_ready',
    title: 'Lab report ready',
    body:
      `${who} for ${tests.join(', ')} (${o.orderNo}, ${branch}) is ready. ` +
      'Open it to view or download the report and the invoice.',
    pushBody: `${who} (${o.orderNo}) is ready to view.`,
    link: patientLink(o),
    refId: o._id.toString(),
    channels: { email: true },
  });
}

/**
 * The payment for an app order that waited for it. Still waiting (even a little late, as long as
 * its day hasn't passed), or let go for that reason: ordered and paid. Otherwise it is only marked
 * paid, and the payments module gives the money back (a cancelled order is worth nothing).
 */
/** Lab and front desk staff: an order a patient placed in the app is in (or they cancelled one). */
async function tellStaff(o: LabOrder, what: 'ordered' | 'cancelled') {
  if (o.bookedBy !== 'patient') return;
  const tests = activeItems(o)
    .map((i) => i.name)
    .join(', ');
  const day = onDay(o.date);
  await notifyStaff({
    permissions: ['lab_orders.manage', 'front_desk.use'],
    branchId: toRef(o.branchId as Ref).id,
    event: `staff.lab_order_${what}`,
    title: what === 'ordered' ? 'New lab order' : 'Lab order cancelled by patient',
    body:
      what === 'ordered'
        ? `${o.orderNo}${o.forPerson ? ` for ${o.forPerson.name}` : ''}: ${tests}, on ${day}.`
        : `${o.orderNo} (${tests}, ${day}) was cancelled by the patient.`,
    link: '/admin/lab-orders',
    refId: o._id.toString(),
  });
}

async function confirmHeldOrder(o: LabOrder, now = new Date()) {
  const id = o._id.toString();
  const stillOn = o.date >= hospitalToday(now);
  const waited =
    o.status === 'pending_payment' ||
    (o.status === 'cancelled' && o.cancelReason === LAB_HOLD_EXPIRED_REASON);
  if (waited && stillOn) {
    const confirmed = await change(
      id,
      { status: o.status, paymentStatus: 'unpaid' },
      { $set: { status: 'ordered', paymentStatus: 'paid' }, $unset: { holdExpiresAt: 1, cancelReason: 1 } },
    );
    if (confirmed) {
      await tellStaff(o, 'ordered');
      return;
    }
  }
  if (o.status === 'pending_payment')
    await change(
      id,
      { status: 'pending_payment' },
      { $set: { status: 'cancelled', cancelReason: LAB_HOLD_EXPIRED_REASON }, $unset: { holdExpiresAt: 1 } },
    );
  await LabOrderModel.updateOne({ _id: id, paymentStatus: 'unpaid' }, { paymentStatus: 'paid' }).exec();
}

async function load(id: string, actor?: AuthUser) {
  if (Types.ObjectId.isValid(id)) await settle({ _id: id });
  const order = await repository.findById(id);
  if (!order || (actor && actor.role !== 'admin' && ownerId(order) !== actor.id)) {
    throw AppError.notFound('Lab order not found');
  }
  return order;
}

/** "Report for CBC.pdf" stays readable; anything odd in a client-supplied name is removed. */
function cleanFileName(name: string, extension: string) {
  const base = name
    .replace(/\.[^.]*$/, '')
    .replace(/[^\w\s.()-]/g, '')
    .trim()
    .slice(0, 100);
  return `${base || 'report'}${extension}`;
}

/** What was on the bill when it was paid: today's total and the tests refunded since. */
const billedFor = (o: LabOrder) => o.total + o.items.reduce((sum, i) => sum + (i.refundAmount ?? 0), 0);

registerMembershipUsage('lab_orders', async (membershipId) => {
  const [row] = await LabOrderModel.aggregate<{ count: number; saved: number }>([
    { $match: { membershipId, status: { $nin: ['pending_payment', 'cancelled'] } } },
    { $group: { _id: null, count: { $sum: 1 }, saved: { $sum: '$discount' } } },
  ]).exec();
  return { label: 'Lab test orders', count: row?.count ?? 0, saved: row?.saved ?? 0 };
});

registerPayable('lab_order', {
  async describe(id) {
    const o = await repository.findById(id);
    if (!o) return null;
    const pending = o.status === 'pending_payment';
    const holdOver = pending && (!o.holdExpiresAt || o.holdExpiresAt <= new Date());
    const released = holdOver || (o.status === 'cancelled' && o.cancelReason === LAB_HOLD_EXPIRED_REASON);
    const reason =
      o.paymentStatus !== 'unpaid'
        ? 'This order is already paid'
        : released
          ? 'These tests were released because the payment was not completed in time. Please book again.'
          : o.status === 'cancelled'
            ? 'This order was cancelled'
            : o.status === 'expired'
              ? 'This booking expired'
              : undefined;
    const tests = activeItems(o).length;
    return {
      patientId: ownerId(o),
      branchId: toRef(o.branchId as Ref).id,
      ...(o.forPerson && { memberId: o.forPerson.memberId.toString() }),
      amount: o.total,
      worth:
        o.status === 'cancelled' ? 0 : o.status === 'expired' ? o.total - (o.expiryRefund ?? 0) : o.total,
      billed: billedFor(o),
      description: `Lab order ${o.orderNo} · ${tests} test${tests === 1 ? '' : 's'}${o.forPerson ? ` · for ${o.forPerson.name}` : ''}`,
      settled: o.paymentStatus !== 'unpaid',
      ...(o.status === 'cancelled' && { cancelled: true }),
      // Booked in the app and waiting for its payment: confirmed online only.
      ...(pending && { onlineOnly: true }),
      ...(pending && !holdOver && o.holdExpiresAt && { holdUntil: o.holdExpiresAt }),
      ...(released && o.paymentStatus === 'unpaid' && { released: true }),
      ...(reason && { notPayableReason: reason }),
    };
  },
  async shortenHold(id, until) {
    await LabOrderModel.updateOne(
      { _id: id, status: 'pending_payment' },
      { $min: { holdExpiresAt: until } },
    ).exec();
  },
  async markPaid(id) {
    const o = await repository.findById(id);
    if (!o) return;
    if (o.status === 'pending_payment' || o.status === 'cancelled') return confirmHeldOrder(o);
    await LabOrderModel.updateOne({ _id: id, paymentStatus: 'unpaid' }, { paymentStatus: 'paid' }).exec();
  },
  async markRefunded(id) {
    await LabOrderModel.updateOne({ _id: id, paymentStatus: 'paid' }, { paymentStatus: 'refunded' }).exec();
  },
  async invoice(id) {
    const o = await repository.findById(id);
    if (!o) return null;
    // A test refunded later stays on the invoice it was paid with; one dropped before paying was never on it.
    const items = o.items.filter((i) => !i.cancelledAt || i.refundAmount !== undefined);
    const discount = items.reduce((sum, i) => sum + i.price, 0) - billedFor(o);
    const patient = o.patientId as Ref;
    const holder = 'name' in patient ? patient : undefined;
    return {
      billTo: {
        name: o.forPerson?.name ?? holder?.name ?? '',
        ...(holder?.phone && { phone: holder.phone }),
      },
      facts: [['Lab order', o.orderNo]],
      items: items.map((i) => ({
        description: i.name,
        detail: `${i.code} · ${i.category}`,
        amount: i.price,
        lab: true,
      })),
      adjustments: discount
        ? [
            {
              label: o.fromHomeCollection
                ? `Paid with home collection ${o.fromHomeCollection.bookingNo}`
                : 'Membership discount',
              amount: -discount,
            },
          ]
        : [],
    };
  },
});

export const labOrderService = {
  /**
   * The background run (every few minutes): holds that ran out, bookings past their last valid
   * day (refund and message), and reminders for paid ones not used yet.
   */
  async sweep(now = new Date()) {
    await releaseExpiredHolds({}, now);
    const expired = await expireOverdue({}, now);
    const reminded = await remindUnused(now);
    return { expired, reminded };
  },

  /** Home collection refunds the orders moved from its visits, once expired or cancelled. */
  onHomeCollectionRefund(hook: HomeCollectionRefundHook) {
    homeCollectionRefund = hook;
  },

  /** `grouped`: booked together with a doctor visit, under that booking and with the id it reserved. */
  async create(
    input: CreateLabOrderInput,
    actor: AuthUser,
    grouped?: { _id: Types.ObjectId; combinedBookingId: Types.ObjectId },
  ) {
    const isAdmin = actor.role === 'admin';
    if (isAdmin && !input.patientId)
      throw AppError.badRequest('patientId is required when ordering for a patient');
    const patientId = isAdmin ? input.patientId! : actor.id;
    if (isAdmin) {
      const patient = await userService.getById(patientId);
      if (patient.role !== 'patient' || !patient.isActive)
        throw AppError.badRequest('Not an active patient account');
    }
    const ahead = Math.round((Date.parse(input.date) - Date.parse(hospitalToday())) / 86_400_000);
    if (ahead < 0 || ahead > MAX_DAYS_AHEAD) {
      throw AppError.badRequest(`Pick a date between today and ${MAX_DAYS_AHEAD} days ahead`);
    }
    await branchService.assertAssignable(input.branchId);

    const tests = await diagnosticTestService.orderable(input.testIds, input.branchId);
    const subtotal = tests.reduce((sum, t) => sum + t.price, 0);
    const forPerson = input.familyMemberId
      ? await familyService.forPerson(patientId, input.familyMemberId)
      : undefined;
    const membership = await membershipService.forBooking(patientId, {
      forFamily: Boolean(forPerson),
      choice: input.membership,
    });
    const discount = discountFor(subtotal, findBenefit(membership?.benefits, 'diagnostics_discount'));
    const { validityDays } = await settingsService.labRules();
    // Fasting tests are given early in the morning, unless the patient chose otherwise.
    const collectionWindow =
      input.collectionWindow ??
      (tests.some((t) => (t.fastingHours ?? 0) > 0) ? 'fasting_morning' : 'anytime');
    // Ordered in the app with something to pay: confirmed by the online payment.
    const waitForPayment = !isAdmin && subtotal - discount > 0;
    if (waitForPayment) paymentService.assertOnlinePayments();

    const order = await repository.create({
      ...grouped,
      orderNo: newOrderNo(),
      patientId: oid(patientId),
      ...(forPerson && { forPerson }),
      ...(input.intake && { intake: input.intake }),
      branchId: oid(input.branchId),
      items: tests.map((t) => ({
        testId: t._id,
        name: t.name,
        code: t.code,
        category: t.category,
        price: t.price,
        turnaroundHours: t.turnaroundHours,
        ...(t.fastingHours && { fastingHours: t.fastingHours }),
        ...(t.sampleType && { sampleType: t.sampleType }),
        ...(t.isPackage && t.includes?.length && { includes: t.includes }),
      })),
      subtotal,
      discount,
      total: subtotal - discount,
      ...(discount > 0 && { membershipId: membership!._id }),
      date: input.date,
      collectionWindow,
      validUntil: addHospitalDays(input.date, validityDays),
      // A zero total (free tests) needs no payment.
      paymentStatus: subtotal - discount === 0 ? 'paid' : 'unpaid',
      ...(waitForPayment && { status: 'pending_payment', holdExpiresAt: prepayHoldUntil() }),
      ...(input.notes && { notes: input.notes }),
      bookedBy: isAdmin ? 'admin' : 'patient',
    });
    // Paid online first: staff hear when the payment confirms it.
    if (order.status === 'ordered') await tellStaff(order, 'ordered');
    return toLabOrderDto(order, { forPatient: !isAdmin });
  },

  /**
   * A home collection the patient missed, given at this branch's lab instead (home collection
   * module). The tests come as they were booked; `prepaid`: the home booking's payment covers
   * them, so nothing more is charged. Valid until `validUntil` (counted from the missed visit).
   */
  async createFromHomeCollection(input: {
    patientId: string;
    forPerson?: LabOrder['forPerson'];
    branchId: string;
    items: Array<
      Pick<
        LabOrderItem,
        | 'testId'
        | 'name'
        | 'code'
        | 'category'
        | 'price'
        | 'turnaroundHours'
        | 'fastingHours'
        | 'sampleType'
        | 'includes'
      >
    >;
    /** What the home booking took off the tests (membership), when it was not paid ahead. */
    discount: number;
    prepaid: boolean;
    date: string;
    validUntil: string;
    homeCollection: { id: Types.ObjectId; bookingNo: string };
    bookedBy: 'patient' | 'admin';
  }) {
    const subtotal = input.items.reduce((sum, i) => sum + i.price, 0);
    const discount = input.prepaid ? subtotal : Math.min(input.discount, subtotal);
    const order = await repository.create({
      orderNo: newOrderNo(),
      patientId: oid(input.patientId),
      ...(input.forPerson && { forPerson: input.forPerson }),
      branchId: oid(input.branchId),
      items: input.items.map((i) => ({ ...i })),
      subtotal,
      discount,
      total: subtotal - discount,
      date: input.date,
      collectionWindow: input.items.some((i) => (i.fastingHours ?? 0) > 0) ? 'fasting_morning' : 'anytime',
      validUntil: input.validUntil,
      status: 'ordered',
      paymentStatus: subtotal - discount === 0 ? 'paid' : 'unpaid',
      fromHomeCollection: input.homeCollection,
      notes: `Moved from home collection ${input.homeCollection.bookingNo}`,
      bookedBy: input.bookedBy,
    });
    return order;
  },

  /** Undoes createFromHomeCollection when the home booking changed meanwhile. */
  async discardFromHomeCollection(id: Types.ObjectId) {
    await LabOrderModel.deleteOne({
      _id: id,
      status: 'ordered',
      'fromHomeCollection.id': { $exists: true },
    }).exec();
  },

  async listMine(patientId: string, { page, limit }: MyLabOrdersQuery) {
    await settle({ patientId });
    const { items, total } = await repository.list({ patientId }, { page, limit });
    return {
      items: items.map((o) => toLabOrderDto(o, { forPatient: true })),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  async list({ page, limit, search, ...filter }: ListLabOrdersQuery) {
    await settle();
    const { items, total } = await repository.list(
      { ...filter, ...(search && { orderNo: new RegExp(escapeRegex(search), 'i') }) },
      { page, limit },
    );
    return { items: items.map((o) => toLabOrderDto(o)), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, actor: AuthUser) {
    return toLabOrderDto(await load(id, actor), { forPatient: actor.role !== 'admin' });
  },

  /** Account deleted: the details typed on the booking form go, the order stays. */
  async forgetIntake(patientId: string) {
    await LabOrderModel.updateMany(
      { patientId, intake: { $exists: true } },
      { $unset: { intake: 1 } },
    ).exec();
  },

  /** A patient's orders still in progress (for account deletion). */
  openForPatient(patientId: string) {
    return LabOrderModel.find({
      patientId,
      status: { $in: ['pending_payment', 'ordered', 'sample_collected', 'processing'] },
    })
      .lean<LabOrder[]>()
      .exec();
  },

  async cancelOwn(id: string, actor: AuthUser, reason?: string) {
    const order = await load(id, actor);
    // Not paid yet: cancelling just lets it go.
    if (order.status === 'pending_payment') {
      await this.applyStatus(id, 'cancelled', reason, ['pending_payment']);
      return this.getById(id, actor);
    }
    if (order.status !== 'ordered') throw AppError.badRequest('Only orders not yet started can be cancelled');
    // Its money sits with the home collection it replaced: the hospital settles that.
    if (order.fromHomeCollection && actor.role !== 'admin')
      throw AppError.badRequest(
        'This visit replaces your home collection: please contact the hospital to cancel it',
      );
    const free = order.total === 0; // nothing was paid, so nothing has to go back
    if (order.paymentStatus === 'paid' && !order.combinedBookingId && !free) {
      throw AppError.badRequest('This order is paid: please contact the hospital to cancel it');
    }
    await this.applyStatus(id, 'cancelled', reason, ['ordered']);
    if (actor.role !== 'admin') await tellStaff(order, 'cancelled');
    return this.getById(id, actor);
  },

  /**
   * Takes one test off an order whose sample isn't taken yet; what was paid for it goes back. The
   * last one left: the whole order is cancelled. The total is only changed if nothing else changed
   * it, or the payment, meanwhile.
   */
  async cancelTest(id: string, testId: string, actor: AuthUser, reason?: string) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const order = await load(id, actor);
      const index = order.items.findIndex((i) => i.testId.toString() === testId);
      const item = order.items[index];
      if (!item) throw AppError.notFound('This test is not part of the order');
      if (item.cancelledAt || order.status === 'cancelled')
        throw AppError.badRequest('This test is already cancelled');
      if (order.status !== 'ordered' && order.status !== 'pending_payment')
        throw AppError.badRequest('The sample is already taken, so this test can no longer be cancelled');
      if (activeItems(order).length === 1) return this.cancelOwn(id, actor, reason);
      const paid = order.paymentStatus === 'paid' && order.total > 0;
      if (paid && !order.combinedBookingId)
        throw AppError.badRequest('This order is paid: please contact the hospital to cancel a test');

      const { subtotal, discount, total, off } = withoutTest(order, item.price);
      const updated = await change(
        id,
        {
          status: order.status,
          paymentStatus: order.paymentStatus,
          total: order.total,
          subtotal: order.subtotal,
        },
        {
          $set: {
            [`items.${index}.cancelledAt`]: new Date(),
            ...(paid && { [`items.${index}.refundAmount`]: off }),
            subtotal,
            discount,
            total,
            ...(total === 0 && order.paymentStatus === 'unpaid' && { paymentStatus: 'paid' }),
          },
        },
      );
      if (!updated) continue;
      // Also when it was unpaid: a payment for the old amount may just have come in.
      await paymentService.refundExcess('lab_order', id, {
        label: `Lab test · ${item.name}`,
        ...(reason && { reason }),
      });
      return this.getById(id, actor);
    }
    throw AppError.conflict('This order is being changed, please try again');
  },

  async updateStatus(id: string, { status, reason }: UpdateLabOrderStatusInput) {
    const order = await load(id);
    if (!TRANSITIONS[order.status].includes(status)) {
      throw AppError.badRequest(
        `Cannot change a ${order.status.replace('_', ' ')} order to ${status.replace('_', ' ')}`,
      );
    }
    // From the status just checked: if it changed meanwhile (e.g. the patient cancelled), this is refused.
    return this.applyStatus(id, status, reason, [order.status]);
  },

  /**
   * Only from the status it has now (or one of `from`): two people acting at once can't undo each
   * other. Cancelling gives back what was paid for the tests.
   */
  async applyStatus(id: string, status: LabOrderStatus, reason?: string, from?: LabOrderStatus[]) {
    const order = await load(id);
    const now = new Date();
    const updated = await change(
      id,
      { status: { $in: from ?? [order.status] } },
      {
        $set: {
          status,
          ...(status === 'cancelled' && reason && { cancelReason: reason }),
          ...(status !== 'cancelled' && !order.sampleCollectedAt && { sampleCollectedAt: now }),
          ...(status === 'report_ready' && { reportReadyAt: now }),
        },
      },
    );
    if (!updated) throw AppError.conflict('This order was changed meanwhile, please try again');
    // Unpaid too: a payment may just have come in.
    if (status === 'cancelled') {
      await paymentService.refundExcess('lab_order', id, {
        label: `Lab tests · ${updated.orderNo}`,
        ...(reason && { reason }),
      });
      // Moved from a home collection: its money is still with that booking.
      if (updated.fromHomeCollection)
        await homeCollectionRefund?.(updated, 100, `Lab booking ${updated.orderNo} cancelled`);
    }
    return toLabOrderDto(await load(id));
  },

  // --- At the hospital: the front desk checks the patient in, the lab takes the sample ---

  /**
   * Puts the patient in today's sample queue with a number. Twice is the same as once. One who was
   * checked in on another day but left without giving the sample gets a new number.
   */
  async checkIn(id: string) {
    const order = await load(id);
    const today = hospitalToday();
    if (order.status === 'cancelled') throw AppError.badRequest('These lab tests were cancelled');
    if (order.status === 'expired')
      throw AppError.badRequest(
        `This booking expired${order.validUntil ? ` after ${onDay(order.validUntil)}` : ''}: please book the tests again`,
      );
    if (order.status === 'pending_payment')
      throw AppError.badRequest(
        'These lab tests were booked in the app and are not paid yet, so they are not confirmed',
      );
    if (order.status !== 'ordered' || order.ticketDate === today) return order;
    const counter = await LabTicketCounterModel.findOneAndUpdate(
      { _id: `${toRef(order.branchId as Ref).id}:${today}` },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' },
    )
      .lean()
      .exec();
    await change(
      id,
      { status: 'ordered', ticketDate: { $ne: today } },
      { $set: { checkedInAt: new Date(), ticketNo: counter.seq, ticketDate: today } },
    );
    return load(id); // a second click at the same moment finds the first one's number
  },

  /** Checked in by mistake: until the sample is taken. */
  async undoCheckIn(id: string) {
    const updated = await change(
      id,
      { status: 'ordered', ticketDate: hospitalToday() },
      { $unset: { checkedInAt: 1, ticketNo: 1, ticketDate: 1 } },
    );
    if (!updated) throw AppError.badRequest('A lab check-in can only be undone before the sample is taken');
    return updated;
  },

  /** A branch's lab day: everyone checked in or expected then. Cancelled ones too, for the front desk. */
  branchDay(branchId: string | undefined, date: string, { cancelled = false } = {}) {
    return LabOrderModel.find({
      ...(branchId && { branchId }),
      $or: [{ date }, { ticketDate: date }],
      // Not confirmed yet (waiting for the online payment): not expected at the hospital.
      status: { $nin: cancelled ? ['pending_payment'] : ['pending_payment', 'cancelled'] },
    })
      .sort({ ticketNo: 1, createdAt: 1 })
      .populate(populate)
      .lean<LabOrder[]>()
      .exec();
  },

  /** The front desk: orders of other days whose sample is still to be taken (`combined`: those booked with a visit). */
  openAt(branchId: string, { combined = false } = {}) {
    const today = hospitalToday();
    return LabOrderModel.find({
      branchId,
      status: 'ordered',
      date: { $gte: addHospitalDays(today, -DESK_DAYS_BACK), $ne: today },
      ...(combined && { combinedBookingId: { $exists: true } }),
    })
      .sort({ date: 1 })
      .limit(1000)
      .populate(populate)
      .lean<LabOrder[]>()
      .exec();
  },

  /** The stored order (for the bookings and front desk modules), or 404. */
  getRecord: (id: string) => load(id),
  async getRecords(ids: string[]) {
    const valid = ids.filter((id) => Types.ObjectId.isValid(id));
    if (valid.length) await settle({ _id: { $in: valid } });
    const orders = await LabOrderModel.find({ _id: { $in: ids } })
      .populate(populate)
      .lean<LabOrder[]>()
      .exec();
    return new Map(orders.map((o) => [o._id.toString(), o]));
  },
  toDto: toLabOrderDto,

  /** Puts an order under a combined booking, if it isn't under one yet and not started. */
  async join(id: string, combinedBookingId: Types.ObjectId) {
    return (
      (await change(
        id,
        { status: { $in: ['ordered', 'pending_payment'] }, combinedBookingId: { $exists: false } },
        { $set: { combinedBookingId } },
      )) !== null
    );
  },
  async leave(id: string, combinedBookingId: Types.ObjectId) {
    await change(id, { combinedBookingId }, { $unset: { combinedBookingId: 1 } });
  },

  /** Stores the file privately and marks the order's report as ready. */
  async addReport(id: string, file: { buffer: Buffer; originalname: string } | undefined, actor: AuthUser) {
    if (!file) throw AppError.badRequest('Attach the report file');
    const kind = ALLOWED_FILES.find((k) => k.magic.every((byte, i) => file.buffer[i] === byte));
    if (!kind) throw AppError.badRequest('Upload a PDF, JPG or PNG file');

    const order = await load(id);
    if (order.status === 'cancelled') throw AppError.badRequest('This order was cancelled');
    if (order.status === 'expired')
      throw AppError.badRequest('This booking expired before the sample was taken');
    if (order.status === 'pending_payment')
      throw AppError.badRequest('This booking is not paid yet, so it is not confirmed');

    const stored = await storage.save(file.buffer, { folder: 'reports', extension: kind.extension });
    const now = new Date();
    const updated = await LabOrderModel.findOneAndUpdate(
      { _id: id, status: { $nin: ['cancelled', 'expired', 'pending_payment'] } },
      {
        $push: {
          reports: {
            fileName: cleanFileName(file.originalname, kind.extension),
            mimeType: kind.mimeType,
            size: file.buffer.length,
            storageKey: stored.key,
            provider: stored.provider,
            uploadedBy: new Types.ObjectId(actor.id),
          },
        },
        status: 'report_ready',
        reportReadyAt: now,
        ...(!order.sampleCollectedAt && { sampleCollectedAt: now }),
      },
      { new: true },
    ).exec();
    if (!updated) {
      await storage.remove(stored);
      throw AppError.conflict('This order was cancelled meanwhile');
    }
    const fresh = await load(id);
    // The first report: the patient is told. More files for the same order come quietly.
    if (order.status !== 'report_ready') await notifyReportReady(fresh);
    return toLabOrderDto(fresh);
  },

  async removeReport(id: string, reportId: string) {
    const order = await load(id);
    const report = order.reports.find((r) => r._id.toString() === reportId);
    if (!report) throw AppError.notFound('Report not found');
    await LabOrderModel.updateOne({ _id: id }, { $pull: { reports: { _id: report._id } } }).exec();
    // With no file left the report isn't ready any more: the corrected one is still to come.
    await change(
      id,
      { status: 'report_ready', 'reports.0': { $exists: false } },
      { $set: { status: 'processing' }, $unset: { reportReadyAt: 1 } },
    );
    await storage.remove({ key: report.storageKey, provider: report.provider });
    return toLabOrderDto(await load(id));
  },

  /** A report's file itself, to show it in the page (same rights as its link). */
  async reportFile(id: string, reportId: string, actor: AuthUser) {
    const order = await load(id, actor);
    if (actor.role !== 'admin' && order.paymentStatus !== 'paid') {
      throw AppError.forbidden('Reports are available once the order is paid');
    }
    const report = order.reports.find((r) => r._id.toString() === reportId);
    if (!report) throw AppError.notFound('Report not found');
    const buffer = await storage.read({ key: report.storageKey, provider: report.provider });
    if (!buffer) throw AppError.notFound('This report file could not be found');
    return { buffer, fileName: report.fileName, mimeType: report.mimeType };
  },

  /** A short-lived download link. Patients get one only for paid orders. */
  async reportLink(id: string, reportId: string, actor: AuthUser, apiBaseUrl: string) {
    const order = await load(id, actor);
    if (actor.role !== 'admin' && order.paymentStatus !== 'paid') {
      throw AppError.forbidden('Reports are available once the order is paid');
    }
    const report = order.reports.find((r) => r._id.toString() === reportId);
    if (!report) throw AppError.notFound('Report not found');
    return storage.downloadLink(
      { key: report.storageKey, provider: report.provider },
      report.fileName,
      apiBaseUrl,
    );
  },

  /**
   * For a doctor seeing this person: their orders that have reports, newest first. `familyMemberId`
   * left out means the account holder.
   */
  withReports(patientId: string, familyMemberId?: string) {
    return LabOrderModel.find({
      patientId,
      'forPerson.memberId': familyMemberId ?? { $exists: false },
      status: { $ne: 'cancelled' },
      'reports.0': { $exists: true },
    })
      .sort({ date: -1, createdAt: -1 })
      .limit(50)
      .lean<LabOrder[]>()
      .exec();
  },

  countOpen: (branchId?: string) =>
    LabOrderModel.countDocuments({
      status: { $in: ['ordered', 'sample_collected', 'processing'] },
      ...(branchId && { branchId }),
    }).exec(),
};
