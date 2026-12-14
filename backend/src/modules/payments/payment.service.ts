import { randomBytes } from 'node:crypto';

import type { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { logger } from '../../core/logger.js';
import { e164Mobile } from '../../core/mobile.js';
import { hospitalDayRange, hospitalToday } from '../../core/time/hospital-time.js';
import { escapeRegex } from '../../infra/crud-repository.js';
import { env } from '../../config/env.js';
import { isRazorpayConfigured, razorpay } from '../../infra/razorpay.js';
import { userService } from '../users/index.js';
import { invoiceDetails, loadPayable, payableHandler } from './payables.js';
import { billService } from './payment.bills.js';
import {
  InvoiceCounterModel,
  PaymentModel,
  type Payment,
  type PaymentPart,
  type PaymentPurpose,
} from './payment.model.js';
import { hasReceipt, invoiceContext, receiptFileName, renderReceiptPdf } from './payment.receipt.js';
import { paymentRepository } from './payment.repository.js';
import type {
  CheckoutDto,
  CheckoutInput,
  CounterPaymentInput,
  ItemInvoiceQuery,
  ListPaymentsQuery,
  MockCompleteInput,
  MyPaymentsQuery,
  PayableDto,
  PayableQuery,
  PaymentDto,
  PaymentGateway,
  RevenueDto,
  RevenueQuery,
  VerifyPaymentInput,
} from './payment.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };
const oid = (id: string) => id as unknown as Types.ObjectId;

export function toPaymentDto(p: Payment): PaymentDto {
  const patient = p.patientId as Ref;
  return {
    id: p._id.toString(),
    // Unpaid payments have no invoice number yet.
    receiptNo: p.receiptNo.startsWith(PENDING_PREFIX) ? '' : p.receiptNo,
    patient:
      'name' in patient
        ? { id: patient._id.toString(), name: patient.name, email: patient.email ?? '', ...(patient.phone && { phone: patient.phone }) }
        : { id: patient.toString(), name: '', email: '' },
    purpose: p.purpose,
    referenceId: p.referenceId.toString(),
    ...(p.branchId && { branch: toRef(p.branchId as Ref) }),
    description: p.description,
    amount: p.amount,
    ...(p.parts?.length && {
      parts: p.parts.map((part) => ({
        purpose: part.purpose,
        referenceId: part.referenceId.toString(),
        amount: part.amount,
      })),
    }),
    method: p.method,
    status: p.status,
    ...(p.razorpayPaymentId && { razorpayPaymentId: p.razorpayPaymentId }),
    ...(p.recordedBy && { recordedBy: toRef(p.recordedBy as Ref) }),
    ...(p.note && { note: p.note }),
    ...(p.paidAt && { paidAt: p.paidAt.toISOString() }),
    createdAt: p.createdAt.toISOString(),
  };
}

/** "26-27" for the financial year (April to March) a hospital date falls in. */
export function financialYear(date: string) {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** INV/26-27/0001: a short running number that restarts each financial year. */
export async function newReceiptNo(onDate = hospitalToday()) {
  const fy = financialYear(onDate);
  const counter = await InvoiceCounterModel.findOneAndUpdate(
    { _id: fy },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  )
    .lean()
    .exec();
  return `INV/${fy}/${String(counter.seq).padStart(4, '0')}`;
}

/** Placeholder until the money arrives, so abandoned payments use up no invoice number. */
const PENDING_PREFIX = 'PENDING-';
const pendingRef = () => `${PENDING_PREFIX}${randomBytes(8).toString('hex')}`;

/** Gives a payment its invoice number once it is paid (only if it has none yet). */
async function issueInvoiceNo(id: Types.ObjectId) {
  const receiptNo = await newReceiptNo();
  await PaymentModel.updateOne({ _id: id, receiptNo: { $regex: `^${PENDING_PREFIX}` } }, { receiptNo }).exec();
  return receiptNo;
}

/** Inclusive hospital-date range → [from, to) instants. Defaults to today. */
function instantRange(from?: string, to?: string) {
  const start = hospitalDayRange(from ?? to ?? hospitalToday()).start;
  const end = hospitalDayRange(to ?? from ?? hospitalToday()).end;
  return { from: start, to: end };
}

/** Razorpay when configured; otherwise the mock gateway where allowed; otherwise none. */
export function paymentGateway(): PaymentGateway | null {
  if (isRazorpayConfigured()) return 'razorpay';
  return (env.MOCK_PAYMENTS ?? env.NODE_ENV !== 'production') ? 'mock' : null;
}

const MOCK_ORDER_PREFIX = 'mock_order_';
const randomHex = () => randomBytes(8).toString('hex');

async function getDto(id: Types.ObjectId | string) {
  const payment = await paymentRepository.findById(id.toString());
  if (!payment) throw AppError.notFound('Payment not found');
  return toPaymentDto(payment);
}

/** For a combined bill: what each item costs now, to record on its payment. */
async function paymentParts(purpose: PaymentPurpose, referenceId: string): Promise<{ parts?: PaymentPart[] }> {
  if (purpose !== 'combined') return {};
  const parts = await billService.parts(referenceId);
  return {
    parts: parts.map((p) => ({ purpose: p.purpose, referenceId: oid(p.referenceId), amount: p.info?.amount ?? 0 })),
  };
}

/** An item's bill lines (each test, the consultation, discounts), when they add up to its amount. */
async function billLines(purpose: PaymentPurpose, referenceId: string, amount: number) {
  const details = await invoiceDetails(purpose, referenceId).catch(() => null);
  if (!details?.items.length) return undefined;
  const lines = [...details.items, ...details.adjustments.map((a) => ({ description: a.label, amount: a.amount }))];
  return lines.reduce((sum, l) => sum + l.amount, 0) === amount ? lines : undefined;
}

/** Razorpay Checkout's prefilled contact details: name, plus email and mobile when known. */
const checkoutPrefill = (p: { name: string; email?: string; mobile?: string }) => ({
  name: p.name,
  ...(p.email && { email: p.email }),
  ...(p.mobile && { contact: e164Mobile(p.mobile) }),
});

export const paymentService = {
  config() {
    const gateway = paymentGateway();
    return { onlineEnabled: gateway !== null, gateway, razorpayKeyId: razorpay.keyId };
  },

  /** What the payment screen shows for an item of the patient's: amount, and whether it's payable. */
  async payable({ purpose, referenceId }: PayableQuery, actor: AuthUser): Promise<PayableDto> {
    const info = await payableHandler(purpose).describe(referenceId);
    if (!info || info.patientId !== actor.id) throw AppError.notFound('Item not found');
    const reason = info.notPayableReason ?? (info.amount <= 0 ? 'Nothing to pay' : undefined);
    const lines = await billLines(purpose, referenceId, info.amount);
    const parts =
      purpose === 'combined'
        ? (await billService.parts(referenceId)).flatMap(({ purpose: kind, referenceId: id, info: part }) => {
            if (!part) return [];
            const why = part.notPayableReason ?? (part.amount <= 0 ? 'Nothing to pay' : undefined);
            return [
              {
                purpose: kind,
                referenceId: id,
                description: part.description,
                amount: part.amount,
                payable: !why,
                ...(why && { reason: why }),
              },
            ];
          })
        : undefined;
    return {
      purpose,
      referenceId,
      description: info.description,
      amount: info.amount,
      payable: !reason,
      ...(reason && { reason }),
      ...(lines && { lines }),
      ...(parts && { parts }),
      ...(info.onlineOnly && { onlineOnly: true }),
    };
  },

  /** One of the patient's own payments, whatever its status (for the payment result screen). */
  async getMine(id: string, actor: AuthUser) {
    const payment = await paymentRepository.findById(id);
    if (!payment || toPaymentDto(payment).patient.id !== actor.id)
      throw AppError.notFound('Payment not found');
    return toPaymentDto(payment);
  },

  /**
   * The PDF receipt of a paid payment. Patients get their own only; admins any.
   * Unpaid, failed and pending payments have no receipt.
   */
  async receipt(id: string, actor: AuthUser) {
    const payment = await paymentRepository.findById(id);
    const dto = payment && toPaymentDto(payment);
    if (!dto || (actor.role !== 'admin' && dto.patient.id !== actor.id))
      throw AppError.notFound('Payment not found');
    if (!hasReceipt(dto)) throw AppError.badRequest('A receipt is issued only once the payment is made');
    return { fileName: receiptFileName(dto), pdf: await renderReceiptPdf(dto, await invoiceContext(dto)) };
  },

  /** The PDF invoice of one item (a visit, a lab order...), paid on its own or within a combined bill. */
  async invoiceFor({ purpose, referenceId }: ItemInvoiceQuery, actor: AuthUser) {
    const payment = await paymentRepository.settledFor(purpose, referenceId);
    if (!payment) throw AppError.notFound('There is no invoice for this yet: it is issued once the payment is made');
    return this.receipt(payment._id.toString(), actor);
  },

  /** The mock gateway's "Pay" / "Fail" buttons: settles or fails a pending mock payment. */
  async completeMock(id: string, { outcome }: MockCompleteInput, actor: AuthUser) {
    if (paymentGateway() !== 'mock') throw AppError.badRequest('The test payment gateway is switched off');
    const payment = await paymentRepository.findById(id);
    if (!payment || toPaymentDto(payment).patient.id !== actor.id)
      throw AppError.notFound('Payment not found');
    if (!payment.razorpayOrderId?.startsWith(MOCK_ORDER_PREFIX))
      throw AppError.badRequest('Not a test payment');
    if (payment.status !== 'pending') throw AppError.conflict('This payment is already complete');

    if (outcome === 'success') await this.settleOnline(payment, `mock_pay_${randomHex()}`);
    else await this.failOnline(payment);
    return getDto(payment._id);
  },

  /** Step 1 of online payment: a Razorpay order the browser opens Checkout with. */
  async checkout({ purpose, referenceId }: CheckoutInput, actor: AuthUser): Promise<CheckoutDto> {
    const gateway = paymentGateway();
    if (!gateway) throw AppError.badRequest('Online payment is not available right now');
    const item = await loadPayable(purpose, referenceId, actor.id);
    const patient = await userService.getById(actor.id);

    const payment = await paymentRepository.create({
      receiptNo: pendingRef(),
      patientId: oid(item.patientId),
      purpose,
      referenceId: oid(referenceId),
      ...(item.branchId && { branchId: oid(item.branchId) }),
      description: item.description,
      amount: item.amount,
      ...(await paymentParts(purpose, referenceId)),
      method: 'online',
      status: 'pending',
    });

    if (gateway === 'mock') {
      const orderId = `${MOCK_ORDER_PREFIX}${randomHex()}`;
      await paymentRepository.updateById(payment._id.toString(), { razorpayOrderId: orderId });
      return {
        paymentId: payment._id.toString(),
        gateway,
        razorpayKeyId: '',
        razorpayOrderId: orderId,
        amountPaise: item.amount * 100,
        currency: 'INR',
        description: item.description,
        prefill: checkoutPrefill(patient),
      };
    }

    const order = await razorpay.createOrder({
      amountPaise: item.amount * 100,
      receipt: payment._id.toString(),
      notes: { paymentId: payment._id.toString(), purpose },
    });
    await paymentRepository.updateById(payment._id.toString(), { razorpayOrderId: order.id });

    return {
      paymentId: payment._id.toString(),
      gateway,
      razorpayKeyId: razorpay.keyId!,
      razorpayOrderId: order.id,
      amountPaise: order.amount,
      currency: 'INR',
      description: item.description,
      prefill: checkoutPrefill(patient),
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
      await this.failOnline(payment);
    }
  },

  /** A failed attempt. Ignored once the payment is settled (events can arrive late or twice). */
  async failOnline(payment: Payment) {
    const moved = await paymentRepository.setStatus(payment._id, ['pending'], { status: 'failed' });
    if (moved.modifiedCount) await payableHandler(payment.purpose).markFailed?.(payment.referenceId.toString());
  },

  async settleOnline(payment: Payment, razorpayPaymentId: string) {
    // The item was paid another way while this payment was open (at the counter, or on its own
    // while it was also in a combined bill): keep the money as a refund rather than paying twice.
    const fresh = await PaymentModel.findById(payment._id).lean<Payment>().exec();
    if (fresh?.status === 'pending' || fresh?.status === 'failed') {
      const item = await payableHandler(payment.purpose).describe(payment.referenceId.toString());
      if (item?.settled) {
        const moved = await paymentRepository.setStatus(payment._id, ['pending', 'failed'], {
          status: 'refund_due',
          razorpayPaymentId,
          paidAt: new Date(),
        });
        if (moved.modifiedCount) await issueInvoiceNo(payment._id);
        logger.warn({ paymentId: payment._id.toString() }, 'Payment for an item already paid: refund due');
        return;
      }
    }
    try {
      // Only the call that moves it to paid gives it a number (verify and webhook both run).
      if (await paymentRepository.settle(payment._id, { razorpayPaymentId })) await issueInvoiceNo(payment._id);
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      // Paid twice (e.g. at the counter while the online payment was in progress).
      const moved = await paymentRepository.setStatus(payment._id, ['pending', 'failed'], {
        status: 'refund_due',
        razorpayPaymentId,
      });
      if (moved.modifiedCount) await issueInvoiceNo(payment._id);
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
    if (item.onlineOnly)
      throw AppError.badRequest('Video consultations are confirmed by online payment only');
    let payment: Payment;
    try {
      payment = await paymentRepository.create({
        receiptNo: pendingRef(),
        patientId: oid(item.patientId),
        purpose,
        referenceId: oid(referenceId),
        ...(item.branchId && { branchId: oid(item.branchId) }),
        description: item.description,
        amount: item.amount,
        ...(await paymentParts(purpose, referenceId)),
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
    payment.receiptNo = await issueInvoiceNo(payment._id);
    await payableHandler(purpose).markPaid(referenceId);
    return toPaymentDto(payment);
  },

  async list({ page, limit, from, to, search, purpose, ...filter }: ListPaymentsQuery) {
    const range = from || to ? instantRange(from, to) : undefined;
    const { items, total } = await paymentRepository.list(
      {
        ...filter,
        // A combined payment also counts as a payment for each kind of item it covers.
        ...(purpose && { $or: [{ purpose }, { 'parts.purpose': purpose }] }),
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

  /** The settled payment of an item, if any (e.g. to refund it). */
  async findPaid(purpose: PaymentPurpose, referenceId: string) {
    const payment = await paymentRepository.findOne({ purpose, referenceId, status: 'paid' });
    return payment ? toPaymentDto(payment) : null;
  },

  /**
   * Sends money back for a settled payment. Online payments go back through the gateway (the
   * test gateway "refunds" instantly); money taken at the counter must be returned by hand, so
   * the caller gets `manual` and tracks it until staff confirm it.
   * Throws when the gateway refuses: the caller records the failure and can retry.
   */
  async refund(
    paymentId: string,
    amount: number,
    notes: Record<string, string> = {},
  ): Promise<{ provider: 'razorpay' | 'mock' | 'manual'; refundId?: string }> {
    const payment = await paymentRepository.findById(paymentId);
    if (!payment || payment.status !== 'paid') throw AppError.badRequest('Payment not found or not paid');
    if (amount <= 0 || amount > payment.amount) throw AppError.badRequest('Invalid refund amount');
    if (payment.method !== 'online' || !payment.razorpayPaymentId) return { provider: 'manual' };
    if (payment.razorpayPaymentId.startsWith('mock_pay_')) {
      return { provider: 'mock', refundId: `mock_rfnd_${randomHex()}` };
    }
    const refund = await razorpay.refund(payment.razorpayPaymentId, { amountPaise: amount * 100, notes });
    return { provider: 'razorpay', refundId: refund.id };
  },

  /** Purposes with a successful payment, e.g. to show "paid" without trusting the client. */
  isPaid: (purpose: PaymentPurpose, referenceId: string) =>
    paymentRepository.exists({ purpose, referenceId, status: 'paid' }),
};
