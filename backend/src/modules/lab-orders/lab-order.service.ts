import { randomBytes } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { addHospitalDays, hospitalToday } from '../../core/time/hospital-time.js';
import { crudRepository, escapeRegex } from '../../infra/crud-repository.js';
import { storage } from '../../infra/storage.js';
import { branchService } from '../branches/index.js';
import { diagnosticTestService } from '../diagnostics/index.js';
import { familyService, toForMemberDto } from '../family/index.js';
import { discountFor, findBenefit, membershipService } from '../memberships/index.js';
import { paymentService, prepayHoldUntil, registerPayable } from '../payments/index.js';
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
        ? { id: patient._id.toString(), name: patient.name, email: patient.email ?? '', ...(patient.phone && { phone: patient.phone }) }
        : { id: patient.toString(), name: '', email: '' },
    ...(o.forPerson && { forMember: toForMemberDto(o.forPerson) }),
    branch: toRef(o.branchId as Ref),
    items: o.items.map((i) => ({
      testId: i.testId.toString(),
      name: i.name,
      code: i.code,
      category: i.category,
      price: i.price,
      ...(i.sampleType && { sampleType: i.sampleType }),
      ...(i.fastingHours && { fastingHours: i.fastingHours }),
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
    status: o.status,
    ...(o.status === 'pending_payment' && o.holdExpiresAt && { holdExpiresAt: o.holdExpiresAt.toISOString() }),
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

/**
 * The payment for an app order that waited for it. Still waiting (even a little late, as long as
 * its day hasn't passed), or let go for that reason: ordered and paid. Otherwise it is only marked
 * paid, and the payments module gives the money back (a cancelled order is worth nothing).
 */
async function confirmHeldOrder(o: LabOrder, now = new Date()) {
  const id = o._id.toString();
  const stillOn = o.date >= hospitalToday(now);
  const waited =
    o.status === 'pending_payment' || (o.status === 'cancelled' && o.cancelReason === LAB_HOLD_EXPIRED_REASON);
  if (waited && stillOn) {
    const confirmed = await change(
      id,
      { status: o.status, paymentStatus: 'unpaid' },
      { $set: { status: 'ordered', paymentStatus: 'paid' }, $unset: { holdExpiresAt: 1, cancelReason: 1 } },
    );
    if (confirmed) return;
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
  if (Types.ObjectId.isValid(id)) await releaseExpiredHolds({ _id: id });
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

registerPayable('lab_order', {
  async describe(id) {
    const o = await repository.findById(id);
    if (!o) return null;
    const pending = o.status === 'pending_payment';
    const holdOver = pending && (!o.holdExpiresAt || o.holdExpiresAt <= new Date());
    const reason =
      o.paymentStatus !== 'unpaid'
        ? 'This order is already paid'
        : holdOver || (o.status === 'cancelled' && o.cancelReason === LAB_HOLD_EXPIRED_REASON)
          ? 'These tests were released because the payment was not completed in time. Please book again.'
          : o.status === 'cancelled'
            ? 'This order was cancelled'
            : undefined;
    const tests = activeItems(o).length;
    return {
      patientId: ownerId(o),
      branchId: toRef(o.branchId as Ref).id,
      ...(o.forPerson && { memberId: o.forPerson.memberId.toString() }),
      amount: o.total,
      worth: o.status === 'cancelled' ? 0 : o.total,
      billed: billedFor(o),
      description: `Lab order ${o.orderNo} · ${tests} test${tests === 1 ? '' : 's'}${o.forPerson ? ` · for ${o.forPerson.name}` : ''}`,
      settled: o.paymentStatus !== 'unpaid',
      // Booked in the app and waiting for its payment: confirmed online only.
      ...(pending && { onlineOnly: true }),
      ...(pending && !holdOver && o.holdExpiresAt && { holdUntil: o.holdExpiresAt }),
      ...(reason && { notPayableReason: reason }),
    };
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
      billTo: { name: o.forPerson?.name ?? holder?.name ?? '', ...(holder?.phone && { phone: holder.phone }) },
      facts: [['Lab order', o.orderNo]],
      items: items.map((i) => ({
        description: i.name,
        detail: `${i.code} · ${i.category}`,
        amount: i.price,
        lab: true,
      })),
      adjustments: discount ? [{ label: 'Membership discount', amount: -discount }] : [],
    };
  },
});

export const labOrderService = {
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
    // Membership benefits belong to the account holder: family members' tests are full price.
    const membership = forPerson ? null : await membershipService.activeFor(patientId);
    const discount = discountFor(subtotal, findBenefit(membership?.benefits, 'diagnostics_discount'));
    // Ordered in the app with something to pay: confirmed by the online payment.
    const waitForPayment = !isAdmin && subtotal - discount > 0;
    if (waitForPayment) paymentService.assertOnlinePayments();

    const order = await repository.create({
      ...grouped,
      orderNo: newOrderNo(),
      patientId: oid(patientId),
      ...(forPerson && { forPerson }),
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
      })),
      subtotal,
      discount,
      total: subtotal - discount,
      ...(discount > 0 && { membershipId: membership!._id }),
      date: input.date,
      // A zero total (free tests) needs no payment.
      paymentStatus: subtotal - discount === 0 ? 'paid' : 'unpaid',
      ...(waitForPayment && { status: 'pending_payment', holdExpiresAt: prepayHoldUntil() }),
      ...(input.notes && { notes: input.notes }),
      bookedBy: isAdmin ? 'admin' : 'patient',
    });
    return toLabOrderDto(order, { forPatient: !isAdmin });
  },

  async listMine(patientId: string, { page, limit }: MyLabOrdersQuery) {
    await releaseExpiredHolds({ patientId });
    const { items, total } = await repository.list({ patientId }, { page, limit });
    return {
      items: items.map((o) => toLabOrderDto(o, { forPatient: true })),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  async list({ page, limit, search, ...filter }: ListLabOrdersQuery) {
    await releaseExpiredHolds();
    const { items, total } = await repository.list(
      { ...filter, ...(search && { orderNo: new RegExp(escapeRegex(search), 'i') }) },
      { page, limit },
    );
    return { items: items.map((o) => toLabOrderDto(o)), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, actor: AuthUser) {
    return toLabOrderDto(await load(id, actor), { forPatient: actor.role !== 'admin' });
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
    const free = order.total === 0; // nothing was paid, so nothing has to go back
    if (order.paymentStatus === 'paid' && !order.combinedBookingId && !free) {
      throw AppError.badRequest('This order is paid: please contact the hospital to cancel it');
    }
    await this.applyStatus(id, 'cancelled', reason, ['ordered']);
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
      if (item.cancelledAt || order.status === 'cancelled') throw AppError.badRequest('This test is already cancelled');
      if (order.status !== 'ordered' && order.status !== 'pending_payment')
        throw AppError.badRequest('The sample is already taken, so this test can no longer be cancelled');
      if (activeItems(order).length === 1) return this.cancelOwn(id, actor, reason);
      const paid = order.paymentStatus === 'paid' && order.total > 0;
      if (paid && !order.combinedBookingId)
        throw AppError.badRequest('This order is paid: please contact the hospital to cancel a test');

      const { subtotal, discount, total, off } = withoutTest(order, item.price);
      const updated = await change(
        id,
        { status: order.status, paymentStatus: order.paymentStatus, total: order.total, subtotal: order.subtotal },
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
    return this.applyStatus(id, status, reason);
  },

  /**
   * Only from the status it has now (or one of `from`): two people acting at once can't undo each
   * other. Cancelling tests booked with a doctor visit gives back what was paid for them.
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
    if (status === 'cancelled' && (updated.combinedBookingId || updated.paymentStatus === 'unpaid'))
      await paymentService.refundExcess('lab_order', id, {
        label: `Lab tests · ${updated.orderNo}`,
        ...(reason && { reason }),
      });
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
    if (order.status === 'pending_payment')
      throw AppError.badRequest('These lab tests were booked in the app and are not paid yet, so they are not confirmed');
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
    if (valid.length) await releaseExpiredHolds({ _id: { $in: valid } });
    const orders = await LabOrderModel.find({ _id: { $in: ids } }).populate(populate).lean<LabOrder[]>().exec();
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

    const stored = await storage.save(file.buffer, { folder: 'reports', extension: kind.extension });
    const now = new Date();
    const updated = await LabOrderModel.findOneAndUpdate(
      { _id: id, status: { $ne: 'cancelled' } },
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
    return toLabOrderDto(await load(id));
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
