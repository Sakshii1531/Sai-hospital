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
import { notifyStaff } from '../inbox/index.js';
import { userService } from '../users/index.js';
import {
  announceOutcome,
  invoiceDetails,
  loadPayable,
  payableHandler,
  refundedElsewhere,
  type InvoiceDetails,
  type RefundRange,
} from './payables.js';
import { billService } from './payment.bills.js';
import {
  InvoiceCounterModel,
  PaymentModel,
  type Payment,
  type PaymentPart,
  type PaymentPurpose,
  type PaymentRefund,
} from './payment.model.js';
import { hasReceipt, invoiceContext, receiptFileName, renderReceiptPdf } from './payment.receipt.js';
import { paymentRepository } from './payment.repository.js';
import { refunds, sendBack, shareOf } from './refunds.js';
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
  PaymentRefundDto,
  RefundParams,
  CompleteRefundInput,
  RevenueDto,
  RevenueQuery,
  VerifyPaymentInput,
} from './payment.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };
const oid = (id: string) => id as unknown as Types.ObjectId;

const toRefundDto = (r: PaymentRefund): PaymentRefundDto => ({
  id: r._id.toString(),
  purpose: r.purpose,
  referenceId: r.referenceId.toString(),
  amount: r.amount,
  label: r.label,
  ...(r.reason && { reason: r.reason }),
  status: r.status,
  ...(r.gatewayRefundId && { gatewayRefundId: r.gatewayRefundId }),
  ...(r.status === 'failed' && r.failureReason && { failureReason: r.failureReason }),
  ...(r.reference && { reference: r.reference }),
  createdAt: r.createdAt.toISOString(),
  ...(r.processedAt && { processedAt: r.processedAt.toISOString() }),
});

export function toPaymentDto(p: Payment): PaymentDto {
  const patient = p.patientId as Ref;
  return {
    id: p._id.toString(),
    // Unpaid payments have no invoice number yet.
    receiptNo: p.receiptNo.startsWith(PENDING_PREFIX) ? '' : p.receiptNo,
    patient:
      'name' in patient
        ? {
            id: patient._id.toString(),
            name: patient.name,
            email: patient.email ?? '',
            ...(patient.phone && { phone: patient.phone }),
          }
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
    ...(p.refunds?.length && { refundedAmount: p.refundedAmount ?? 0, refunds: p.refunds.map(toRefundDto) }),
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
  await PaymentModel.updateOne(
    { _id: id, receiptNo: { $regex: `^${PENDING_PREFIX}` } },
    { receiptNo },
  ).exec();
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

/** Reconciliation looks at open online payments started between these ages, at most this many a run. */
const RECONCILE_MIN_AGE_MS = 10 * 60_000;
const RECONCILE_MAX_AGE_MS = 2 * 24 * 60 * 60_000;
const RECONCILE_BATCH = 200;
/** A repeated "Pay" within this time reuses the open payment and its order. */
const CHECKOUT_REUSE_MS = 60 * 60_000;

/** Whether two combined bills cover the same items at the same amounts (both undefined: not combined). */
const sameParts = (a: PaymentPart[] | undefined, b: PaymentPart[] | undefined) => {
  const key = (parts: PaymentPart[] | undefined) =>
    (parts ?? [])
      .map((p) => `${p.purpose}:${p.referenceId.toString()}:${p.amount}`)
      .sort()
      .join('|');
  return key(a) === key(b);
};
const randomHex = () => randomBytes(8).toString('hex');

async function getDto(id: Types.ObjectId | string) {
  const payment = await paymentRepository.findById(id.toString());
  if (!payment) throw AppError.notFound('Payment not found');
  return toPaymentDto(payment);
}

/** For a combined bill: what each item costs now, to record on its payment. */
async function paymentParts(
  purpose: PaymentPurpose,
  referenceId: string,
): Promise<{ parts?: PaymentPart[] }> {
  if (purpose !== 'combined') return {};
  const parts = await billService.parts(referenceId);
  return {
    parts: parts.map((p) => ({
      purpose: p.purpose,
      referenceId: oid(p.referenceId),
      amount: p.info?.amount ?? 0,
    })),
  };
}

/** What a payment pays for: its parts when it is a combined bill. */
const itemsOf = ({ purpose, referenceId, parts }: Pick<Payment, 'purpose' | 'referenceId' | 'parts'>) =>
  (parts?.length ? parts : [{ purpose, referenceId }]).map((item) => ({
    purpose: item.purpose,
    referenceId: item.referenceId.toString(),
  }));

/** An item's bill lines (each test, the consultation, discounts), when they add up to its amount. */
async function billLines(purpose: PaymentPurpose, referenceId: string, amount: number) {
  const details = await invoiceDetails(purpose, referenceId).catch(() => null);
  if (!details?.items.length) return undefined;
  const lines = [
    ...details.items,
    ...details.adjustments.map((a) => ({ description: a.label, amount: a.amount })),
  ];
  return lines.reduce((sum, l) => sum + l.amount, 0) === amount ? lines : undefined;
}

/** For the reception, which isn't told what people are tested for: the tests as one line. */
function groupTests(items: InvoiceDetails['items']) {
  const tests = items.filter((i) => i.lab);
  if (!tests.length) return items;
  const first = items.indexOf(tests[0]!);
  return items.flatMap((item, n) =>
    n === first
      ? [
          {
            description: `Lab tests (${tests.length})`,
            amount: tests.reduce((sum, t) => sum + t.amount, 0),
            lab: true,
          },
        ]
      : item.lab
        ? []
        : [item],
  );
}
export const refundLabel = (r: Pick<PaymentRefundDto, 'purpose' | 'label'>) =>
  r.purpose === 'lab_order' ? 'Lab tests' : r.label;
const withoutTestNames = (p: PaymentDto): PaymentDto => ({
  ...p,
  ...(p.refunds && { refunds: p.refunds.map((r) => ({ ...r, label: refundLabel(r) })) }),
});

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

  /** App bookings with something to pay are paid online first: refused when nothing can take the money. */
  assertOnlinePayments() {
    if (!paymentGateway())
      throw AppError.badRequest(
        'Online payment is not available right now, so this can’t be booked in the app. Please call the hospital or book at the reception.',
      );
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
      ...(info.holdUntil && !reason && { holdUntil: info.holdUntil.toISOString() }),
      ...(info.video && { video: true }),
      ...(info.released && { released: true }),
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
  async receipt(id: string, actor: AuthUser, { hideTests = false } = {}) {
    const payment = await paymentRepository.findById(id);
    const dto = payment && toPaymentDto(payment);
    if (!dto || (actor.role !== 'admin' && dto.patient.id !== actor.id))
      throw AppError.notFound('Payment not found');
    if (!hasReceipt(dto)) throw AppError.badRequest('A receipt is issued only once the payment is made');
    const context = await invoiceContext(dto);
    return {
      fileName: receiptFileName(dto),
      pdf: hideTests
        ? await renderReceiptPdf(withoutTestNames(dto), { ...context, items: groupTests(context.items) })
        : await renderReceiptPdf(dto, context),
    };
  },

  /** The PDF invoice of one item (a visit, a lab order...), paid on its own or within a combined bill. */
  async invoiceFor(
    { purpose, referenceId }: ItemInvoiceQuery,
    actor: AuthUser,
    options?: { hideTests?: boolean },
  ) {
    const payment = await paymentRepository.settledFor(purpose, referenceId);
    if (!payment)
      throw AppError.notFound('There is no invoice for this yet: it is issued once the payment is made');
    return this.receipt(payment._id.toString(), actor, options);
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
    const { parts } = await paymentParts(purpose, referenceId);
    const started = (paymentId: string, razorpayOrderId: string): CheckoutDto => ({
      paymentId,
      gateway,
      razorpayKeyId: gateway === 'mock' ? '' : razorpay.keyId!,
      razorpayOrderId,
      amountPaise: item.amount * 100,
      currency: 'INR',
      description: item.description,
      prefill: checkoutPrefill(patient),
    });

    // "Pay" pressed again (the window closed, the page reloaded): carry on with the payment still
    // open for the same bill rather than open another. Razorpay takes new tries on the same order.
    const open = await paymentRepository.openCheckout({
      patientId: item.patientId,
      purpose,
      referenceId,
      amount: item.amount,
      mock: gateway === 'mock',
      since: new Date(Date.now() - CHECKOUT_REUSE_MS),
    });
    if (open?.razorpayOrderId && sameParts(open.parts, parts))
      return started(open._id.toString(), open.razorpayOrderId);

    const payment = await paymentRepository.create({
      receiptNo: pendingRef(),
      patientId: oid(item.patientId),
      purpose,
      referenceId: oid(referenceId),
      ...(item.branchId && { branchId: oid(item.branchId) }),
      description: item.description,
      amount: item.amount,
      ...(parts && { parts }),
      method: 'online',
      status: 'pending',
    });
    const paymentId = payment._id.toString();

    const orderId =
      gateway === 'mock'
        ? `${MOCK_ORDER_PREFIX}${randomHex()}`
        : (
            await razorpay.createOrder({
              amountPaise: item.amount * 100,
              receipt: paymentId,
              notes: { paymentId, purpose },
            })
          ).id;
    await paymentRepository.updateById(paymentId, { razorpayOrderId: orderId });
    return started(paymentId, orderId);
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
    // The signature also covers a payment the bank only approved. Until it is captured no money is
    // ours, and it goes back to the patient by itself: it stays open, for `reconcile` to look at.
    if (await razorpay.ensureCaptured(input.razorpayPaymentId, payment.amount * 100))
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
    } else if (event.event === 'payment.authorized') {
      if (await razorpay.ensureCaptured(entity.id, payment.amount * 100))
        await this.settleOnline(payment, entity.id);
    } else if (event.event === 'payment.failed') {
      await this.failOnline(payment);
    }
  },

  /**
   * The safety net under the safety net: asks Razorpay about recent online payments still open
   * here, and settles those it took money for. Catches a browser closed before step 2 when a
   * webhook was missed (not set up, or not delivered). Settling is idempotent, as for the webhook.
   */
  async reconcile(now = new Date()) {
    const removed = await this.removeAbandoned(now);
    await this.refundOwed();
    if (!isRazorpayConfigured()) return { checked: 0, settled: 0, removed };
    const open = await PaymentModel.find({
      method: 'online',
      status: { $in: ['pending', 'failed'] },
      razorpayOrderId: { $exists: true, $not: new RegExp(`^${MOCK_ORDER_PREFIX}`) },
      // Younger ones may still be in Checkout; older ones are long abandoned.
      createdAt: {
        $gte: new Date(now.getTime() - RECONCILE_MAX_AGE_MS),
        $lt: new Date(now.getTime() - RECONCILE_MIN_AGE_MS),
      },
    })
      .sort({ createdAt: -1 })
      .limit(RECONCILE_BATCH)
      .lean<Payment[]>()
      .exec();
    let settled = 0;
    for (const payment of open) if ((await this.settleIfCaptured(payment)) === 'settled') settled += 1;
    return { checked: open.length, settled, removed };
  },

  /** Asks Razorpay whether it took money on this payment's order, and settles it if so. */
  async settleIfCaptured(payment: Payment): Promise<'settled' | 'nothing' | 'unknown'> {
    try {
      const attempts = await razorpay.orderPayments(payment.razorpayOrderId!);
      const captured =
        attempts.find((a) => a.status === 'captured') ?? attempts.find((a) => a.status === 'authorized');
      if (!captured) return 'nothing';
      // Approved by the bank but never captured: taken now, or looked at again next time.
      if (
        captured.status === 'authorized' &&
        !(await razorpay.ensureCaptured(captured.id, payment.amount * 100))
      )
        return 'unknown';
      await this.settleOnline(payment, captured.id);
      logger.warn(
        { paymentId: payment._id.toString() },
        'Online payment found by reconciliation, not by verify or webhook',
      );
      return 'settled';
    } catch (err) {
      logger.error({ err, paymentId: payment._id.toString() }, 'Could not reconcile an online payment');
      return 'unknown';
    }
  },

  /** Second payments still owed to the patient with no refund under way (from before these were automatic). */
  async refundOwed() {
    for (const payment of await paymentRepository.owedWhole(RECONCILE_BATCH)) {
      const real = payment.razorpayPaymentId && !payment.razorpayPaymentId.startsWith('mock_pay_');
      if (real && !isRazorpayConfigured()) continue;
      await refunds.whole(payment, ['refund_due']);
    }
  },

  /**
   * Deletes online payments opened and never paid (the patient left Checkout), once too old to be
   * paid still. They hold no money and no invoice number. A Razorpay one is asked about one last
   * time first; one that can't be checked (no keys now, or Razorpay down) is kept for later.
   */
  async removeAbandoned(now = new Date()) {
    const stale = await paymentRepository.abandoned(
      new Date(now.getTime() - RECONCILE_MAX_AGE_MS),
      RECONCILE_BATCH,
    );
    let removed = 0;
    for (const payment of stale) {
      const mock = payment.razorpayOrderId?.startsWith(MOCK_ORDER_PREFIX) ?? true;
      if (!mock) {
        if (!isRazorpayConfigured()) continue;
        if ((await this.settleIfCaptured(payment)) !== 'nothing') continue;
      }
      if (await paymentRepository.removeAbandoned(payment._id)) removed += 1;
    }
    return removed;
  },

  /** A failed attempt. Ignored once the payment is settled (events can arrive late or twice). */
  async failOnline(payment: Payment) {
    const moved = await paymentRepository.setStatus(payment._id, ['pending'], { status: 'failed' });
    if (!moved.modifiedCount) return;
    await payableHandler(payment.purpose).markFailed?.(payment.referenceId.toString());
    await announceOutcome(itemsOf(payment), 'failed');
  },

  async settleOnline(payment: Payment, razorpayPaymentId: string) {
    // The item was paid another way while this payment was open (at the counter, or on its own
    // while it was also in a combined bill): the money goes back rather than paying twice.
    const giveBack = async () => {
      const moved = await refunds.whole(payment, ['pending', 'failed'], {
        razorpayPaymentId,
        paidAt: new Date(),
      });
      if (!moved) return;
      await issueInvoiceNo(payment._id);
      logger.warn({ paymentId: payment._id.toString() }, 'Payment for an item already paid: refunded');
    };
    const fresh = await PaymentModel.findById(payment._id).lean<Payment>().exec();
    if (fresh?.status === 'pending' || fresh?.status === 'failed') {
      const item = await payableHandler(payment.purpose).describe(payment.referenceId.toString());
      if (item?.settled) return giveBack();
    }
    let settledNow: boolean;
    try {
      // Only the call that moves it to paid gives it a number (verify and webhook both run).
      settledNow = (await paymentRepository.settle(payment._id, { razorpayPaymentId })) !== null;
      if (settledNow) await issueInvoiceNo(payment._id);
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      // Paid twice (e.g. at the counter while the online payment was in progress).
      return giveBack();
    }
    // Runs on every confirmation (verify and webhook); handlers are idempotent.
    const current = await paymentRepository.findById(payment._id.toString());
    if (current?.status !== 'paid') return;
    await payableHandler(payment.purpose).markPaid(payment.referenceId.toString());
    if (settledNow) await this.refundCancelledMeanwhile(payment);
    await announceOutcome(itemsOf(payment), 'paid');
  },

  /** A visit or test cancelled, or paid another way, while its payment was on the way: that money goes back. */
  async refundCancelledMeanwhile(
    payment: Pick<Payment, 'purpose' | 'referenceId' | 'parts'> &
      Partial<Pick<Payment, '_id' | 'receiptNo' | 'description' | 'branchId'>>,
  ) {
    for (const item of itemsOf(payment)) {
      const refunded = await refunds.excess(item.purpose, item.referenceId, {
        label: 'Paid more than was due',
      });
      // Paid after its time was released and taken (or it was cancelled meanwhile): never booked
      // twice, the money goes back, and the hospital is told so it can call the patient.
      if (refunded > 0)
        await notifyStaff({
          permissions: ['payments.view'],
          ...(payment.branchId && { branchId: payment.branchId }),
          event: 'staff.late_payment_refunded',
          title: 'Late payment refunded',
          body: `A payment${payment.receiptNo ? ` (${payment.receiptNo})` : ''} for ${
            payment.description ?? 'a booking'
          } arrived after the booking was released or cancelled: ₹${refunded} is being refunded. Call the patient to book again.`,
          link: '/admin/payments',
          ...(payment._id && { refId: payment._id.toString() }),
        }).catch((err: unknown) => logger.error({ err }, 'Could not alert staff of a late payment'));
    }
  },

  /** Front desk: cash / card machine / UPI QR at the counter. */
  async recordCounter({ purpose, referenceId, method, note }: CounterPaymentInput, actor: AuthUser) {
    const item = await loadPayable(purpose, referenceId);
    if (item.onlineOnly)
      throw AppError.badRequest(
        'This booking is confirmed by its online payment only. For someone at the counter, book a new visit or tests.',
      );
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
    await this.refundCancelledMeanwhile(payment);
    await announceOutcome(itemsOf(payment), 'paid');
    return getDto(payment._id);
  },

  async list({ page, limit, from, to, search, purpose, refunds: withRefunds, ...filter }: ListPaymentsQuery) {
    const range = from || to ? instantRange(from, to) : undefined;
    const { items, total } = await paymentRepository.list(
      {
        ...filter,
        // A combined payment also counts as a payment for each kind of item it covers.
        ...(purpose && { $or: [{ purpose }, { 'parts.purpose': purpose }] }),
        ...(withRefunds && { 'refunds.status': { $in: ['manual', 'failed', 'processing'] } }),
        ...(range && { createdAt: { $gte: range.from, $lt: range.to } }),
        ...(search && { receiptNo: new RegExp(escapeRegex(search), 'i') }),
      },
      { page, limit },
    );
    return { items: items.map(toPaymentDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async listMine(patientId: string, { page, limit, referenceId }: MyPaymentsQuery) {
    const { items, total } = await paymentRepository.list(
      {
        patientId,
        status: { $in: ['paid', 'refund_due'] },
        ...(referenceId && { $or: [{ referenceId }, { 'parts.referenceId': referenceId }] }),
      },
      { page, limit },
    );
    return { items: items.map(toPaymentDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** Money received and given back between two hospital dates (inclusive), by method and purpose. */
  async revenue({ branchId, from, to }: RevenueQuery): Promise<RevenueDto> {
    const range = { ...instantRange(from, to), branchId };
    const [received, refunded] = await Promise.all([paymentRepository.revenue(range), this.refunded(range)]);
    return { ...received, refunded, net: received.total - refunded };
  },

  /** Money given back in a period, for any reason (see `registerRefundSource`). */
  async refunded(range: RefundRange) {
    const [own, elsewhere] = await Promise.all([paymentRepository.refunded(range), refundedElsewhere(range)]);
    return own + elsewhere;
  },

  /** The payment that covers an item, on its own or within a combined bill, if any. */
  async settledFor(purpose: PaymentPurpose, referenceId: string) {
    const payment = await paymentRepository.settledFor(purpose, referenceId);
    return payment ? getDto(payment._id) : null;
  },

  /**
   * The settled payment of an item, if any (e.g. to refund it): its own, or a combined bill it was
   * paid in. Then `amount` is the item's share of that bill, the most that can go back for it.
   */
  async findPaid(purpose: PaymentPurpose, referenceId: string) {
    const payment =
      (await paymentRepository.findOne({ purpose, referenceId, status: 'paid' })) ??
      (await paymentRepository.findOne({ status: 'paid', parts: { $elemMatch: { purpose, referenceId } } }));
    if (!payment) return null;
    const dto = toPaymentDto(payment);
    return payment.parts?.length ? { ...dto, amount: shareOf(payment, purpose, referenceId) } : dto;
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
    if (!payment) throw AppError.badRequest('Payment not found or not paid');
    return sendBack(payment, amount, notes);
  },

  /** For a visit or lab order: gives back what was paid above what it is worth now. See refunds.ts. */
  refundExcess: (purpose: PaymentPurpose, referenceId: string, why: { label: string; reason?: string }) =>
    refunds.excess(purpose, referenceId, why),

  /** What was paid and given back for one item, over all its payments. */
  async moneyFor(purpose: PaymentPurpose, referenceId: string) {
    const payments = await paymentRepository.paidFor(purpose, referenceId);
    const dtos = payments.map(toPaymentDto);
    return {
      paid: dtos.reduce(
        (sum, p) =>
          sum +
          (p.parts
            ? p.parts.filter((x) => x.referenceId === referenceId).reduce((n, x) => n + x.amount, 0)
            : p.amount),
        0,
      ),
      invoices: dtos.map((p) => ({ paymentId: p.id, receiptNo: p.receiptNo })),
      refunds: dtos.flatMap((p) =>
        (p.refunds ?? [])
          .filter((r) => r.referenceId === referenceId)
          .map((r) => ({ ...r, paymentId: p.id, method: p.method })),
      ),
    };
  },

  /** Money to hand back at the hospital, by the visit or lab order it was paid for. */
  async manualRefundsFor(referenceIds: string[]) {
    const owed = new Map<string, number>();
    if (!referenceIds.length) return owed;
    for (const p of await paymentRepository.withManualRefunds(referenceIds))
      for (const r of p.refunds ?? [])
        if (r.status === 'manual') {
          const id = r.referenceId.toString();
          owed.set(id, (owed.get(id) ?? 0) + r.amount);
        }
    return owed;
  },

  /** The reception handed back all that is due for these items. */
  async completeManualRefunds(referenceIds: string[], actor: AuthUser) {
    let done = 0;
    for (const p of await paymentRepository.withManualRefunds(referenceIds))
      for (const r of p.refunds ?? [])
        if (r.status === 'manual' && referenceIds.includes(r.referenceId.toString())) {
          await refunds.complete(p, r._id.toString(), actor);
          done += r.amount;
        }
    return done;
  },

  /** Staff: money handed back for a refund that couldn't go back online. */
  async completeRefund({ id, refundId }: RefundParams, { reference }: CompleteRefundInput, actor: AuthUser) {
    const payment = await paymentRepository.findById(id);
    if (!payment) throw AppError.notFound('Payment not found');
    await refunds.complete(payment, refundId, actor, reference);
    return getDto(id);
  },

  async retryRefund({ id, refundId }: RefundParams) {
    const payment = await paymentRepository.findById(id);
    if (!payment) throw AppError.notFound('Payment not found');
    await refunds.retry(payment, refundId);
    return getDto(id);
  },

  /** Purposes with a successful payment, e.g. to show "paid" without trusting the client. */
  isPaid: (purpose: PaymentPurpose, referenceId: string) =>
    paymentRepository.exists({ purpose, referenceId, status: 'paid' }),
};
