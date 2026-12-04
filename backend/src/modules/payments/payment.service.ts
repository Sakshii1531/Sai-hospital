import { randomBytes } from 'node:crypto';

import type { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { logger } from '../../core/logger.js';
import { hospitalDayRange, hospitalToday } from '../../core/time/hospital-time.js';
import { escapeRegex } from '../../infra/crud-repository.js';
import { isRazorpayConfigured, razorpay } from '../../infra/razorpay.js';
import { userService } from '../users/index.js';
import { loadPayable, payableHandler } from './payables.js';
import type { Payment, PaymentPurpose } from './payment.model.js';
import { paymentRepository } from './payment.repository.js';
import type {
  CheckoutDto,
  CheckoutInput,
  CounterPaymentInput,
  ListPaymentsQuery,
  MyPaymentsQuery,
  PaymentDto,
  RevenueDto,
  RevenueQuery,
  VerifyPaymentInput,
} from './payment.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string };
const oid = (id: string) => id as unknown as Types.ObjectId;

export function toPaymentDto(p: Payment): PaymentDto {
  const patient = p.patientId as Ref;
  return {
    id: p._id.toString(),
    receiptNo: p.receiptNo,
    patient:
      'name' in patient
        ? { id: patient._id.toString(), name: patient.name, email: patient.email ?? '' }
        : { id: patient.toString(), name: '', email: '' },
    purpose: p.purpose,
    referenceId: p.referenceId.toString(),
    ...(p.branchId && { branch: toRef(p.branchId as Ref) }),
    description: p.description,
    amount: p.amount,
    method: p.method,
    status: p.status,
    ...(p.razorpayPaymentId && { razorpayPaymentId: p.razorpayPaymentId }),
    ...(p.recordedBy && { recordedBy: toRef(p.recordedBy as Ref) }),
    ...(p.note && { note: p.note }),
    ...(p.paidAt && { paidAt: p.paidAt.toISOString() }),
    createdAt: p.createdAt.toISOString(),
  };
}

/** RCPT-20261204-7KQ2XA: date for humans, random part for uniqueness. */
const newReceiptNo = () =>
  `RCPT-${hospitalToday().replaceAll('-', '')}-${randomBytes(4).toString('hex').slice(0, 6).toUpperCase()}`;

/** Inclusive hospital-date range → [from, to) instants. Defaults to today. */
function instantRange(from?: string, to?: string) {
  const start = hospitalDayRange(from ?? to ?? hospitalToday()).start;
  const end = hospitalDayRange(to ?? from ?? hospitalToday()).end;
  return { from: start, to: end };
}

async function getDto(id: Types.ObjectId | string) {
  const payment = await paymentRepository.findById(id.toString());
  if (!payment) throw AppError.notFound('Payment not found');
  return toPaymentDto(payment);
}

export const paymentService = {
  config() {
    return { onlineEnabled: isRazorpayConfigured(), razorpayKeyId: razorpay.keyId };
  },

  /** Step 1 of online payment: a Razorpay order the browser opens Checkout with. */
  async checkout({ purpose, referenceId }: CheckoutInput, actor: AuthUser): Promise<CheckoutDto> {
    if (!isRazorpayConfigured()) throw AppError.badRequest('Online payment is not available right now');
    const item = await loadPayable(purpose, referenceId, actor.id);
    const patient = await userService.getById(actor.id);

    const payment = await paymentRepository.create({
      receiptNo: newReceiptNo(),
      patientId: oid(item.patientId),
      purpose,
      referenceId: oid(referenceId),
      ...(item.branchId && { branchId: oid(item.branchId) }),
      description: item.description,
      amount: item.amount,
      method: 'online',
      status: 'pending',
    });

    const order = await razorpay.createOrder({
      amountPaise: item.amount * 100,
      receipt: payment.receiptNo,
      notes: { paymentId: payment._id.toString(), purpose },
    });
    await paymentRepository.updateById(payment._id.toString(), { razorpayOrderId: order.id });

    return {
      paymentId: payment._id.toString(),
      razorpayKeyId: razorpay.keyId!,
      razorpayOrderId: order.id,
      amountPaise: order.amount,
      currency: 'INR',
      description: item.description,
      prefill: { name: patient.name, email: patient.email },
    };
  },

  /** Step 2: Checkout's success callback, verified by its signature before we trust it. */
  async verify(input: VerifyPaymentInput, actor: AuthUser) {
    const payment = await paymentRepository.findByOrderId(input.razorpayOrderId);
    if (!payment || payment.patientId.toString() !== actor.id) throw AppError.notFound('Payment not found');
    if (
      !razorpay.verifyPaymentSignature(
        input.razorpayOrderId,
        input.razorpayPaymentId,
        input.razorpaySignature,
      )
    ) {
      throw AppError.badRequest('Payment could not be verified');
    }
    await this.settleOnline(payment, input.razorpayPaymentId);
    return getDto(payment._id);
  },

  /** Razorpay webhooks: the safety net when the browser closes before step 2. */
  async handleWebhook(rawBody: Buffer, signature: string | undefined) {
    if (!signature || !razorpay.verifyWebhookSignature(rawBody, signature)) {
      throw AppError.badRequest('Invalid webhook signature');
    }
    const event = JSON.parse(rawBody.toString('utf8')) as {
      event: string;
      payload?: { payment?: { entity?: { id: string; order_id?: string } } };
    };
    const entity = event.payload?.payment?.entity;
    if (!entity?.order_id) return;
    const payment = await paymentRepository.findByOrderId(entity.order_id);
    if (!payment) return; // not ours (e.g. another app on the same account)

    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      await this.settleOnline(payment, entity.id);
    } else if (event.event === 'payment.failed') {
      await paymentRepository.setStatus(payment._id, 'pending', { status: 'failed' });
    }
  },

  async settleOnline(payment: Payment, razorpayPaymentId: string) {
    try {
      await paymentRepository.settle(payment._id, { razorpayPaymentId });
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      // Paid twice (e.g. at the counter while the online payment was in progress).
      await paymentRepository.setStatus(payment._id, 'pending', { status: 'refund_due', razorpayPaymentId });
      logger.warn({ paymentId: payment._id.toString() }, 'Duplicate payment received: refund due');
      return;
    }
    // Runs on every confirmation (verify and webhook); handlers are idempotent.
    const current = await paymentRepository.findById(payment._id.toString());
    if (current?.status === 'paid')
      await payableHandler(payment.purpose).markPaid(payment.referenceId.toString());
  },

  /** Front desk: cash / card machine / UPI QR at the counter. */
  async recordCounter({ purpose, referenceId, method, note }: CounterPaymentInput, actor: AuthUser) {
    const item = await loadPayable(purpose, referenceId);
    let payment: Payment;
    try {
      payment = await paymentRepository.create({
        receiptNo: newReceiptNo(),
        patientId: oid(item.patientId),
        purpose,
        referenceId: oid(referenceId),
        ...(item.branchId && { branchId: oid(item.branchId) }),
        description: item.description,
        amount: item.amount,
        method,
        status: 'paid',
        paidAt: new Date(),
        recordedBy: oid(actor.id),
        ...(note && { note }),
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) throw AppError.conflict('This item has already been paid');
      throw err;
    }
    await payableHandler(purpose).markPaid(referenceId);
    return toPaymentDto(payment);
  },

  async list({ page, limit, from, to, search, ...filter }: ListPaymentsQuery) {
    const range = from || to ? instantRange(from, to) : undefined;
    const { items, total } = await paymentRepository.list(
      {
        ...filter,
        ...(range && { createdAt: { $gte: range.from, $lt: range.to } }),
        ...(search && { receiptNo: new RegExp(escapeRegex(search), 'i') }),
      },
      { page, limit },
    );
    return { items: items.map(toPaymentDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async listMine(patientId: string, { page, limit }: MyPaymentsQuery) {
    const { items, total } = await paymentRepository.list(
      { patientId, status: { $in: ['paid', 'refund_due'] } },
      { page, limit },
    );
    return { items: items.map(toPaymentDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** Money received between two hospital dates (inclusive), by method and purpose. */
  revenue({ branchId, from, to }: RevenueQuery): Promise<RevenueDto> {
    return paymentRepository.revenue({ ...instantRange(from, to), branchId });
  },

  /** Purposes with a successful payment, e.g. to show "paid" without trusting the client. */
  isPaid: (purpose: PaymentPurpose, referenceId: string) =>
    paymentRepository.exists({ purpose, referenceId, status: 'paid' }),
};
