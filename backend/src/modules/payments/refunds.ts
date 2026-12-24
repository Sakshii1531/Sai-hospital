import { randomBytes } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { razorpay } from '../../infra/razorpay.js';
import { payableHandler } from './payables.js';
import type { Payment, PaymentPurpose, PaymentRefund } from './payment.model.js';
import { paymentRepository } from './payment.repository.js';

/** A refund still "processing" after this long was cut short (e.g. the server restarted): it may be tried again. */
const STUCK_AFTER_MS = 5 * 60_000;

const sameItem = (
  r: { purpose: PaymentPurpose; referenceId: Types.ObjectId },
  purpose: PaymentPurpose,
  id: string,
) => r.purpose === purpose && r.referenceId.toString() === id;

/** What this payment paid for the item: all of it, or the item's share of a combined bill. */
export function shareOf(payment: Payment, purpose: PaymentPurpose, referenceId: string) {
  if (payment.parts?.length)
    return payment.parts
      .filter((p) => sameItem(p, purpose, referenceId))
      .reduce((sum, p) => sum + p.amount, 0);
  return sameItem(payment, purpose, referenceId) ? payment.amount : 0;
}

const givenFor = (payment: Payment, purpose: PaymentPurpose, referenceId: string) =>
  (payment.refunds ?? []).filter((r) => sameItem(r, purpose, referenceId));
const sum = (refunds: PaymentRefund[]) => refunds.reduce((total, r) => total + r.amount, 0);

/**
 * Sends money back for a settled payment. Online payments go back through the gateway (the test
 * gateway "refunds" instantly); money taken at the counter must be returned by hand: `manual`.
 * Throws when the gateway refuses. `key` makes asking twice refund once.
 */
export async function sendBack(
  payment: Payment,
  amount: number,
  notes: Record<string, string> = {},
  key?: string,
): Promise<{ provider: 'razorpay' | 'mock' | 'manual'; refundId?: string }> {
  if (payment.status !== 'paid' && payment.status !== 'refund_due')
    throw AppError.badRequest('Payment not found or not paid');
  if (amount <= 0 || amount > payment.amount) throw AppError.badRequest('Invalid refund amount');
  if (payment.method !== 'online' || !payment.razorpayPaymentId) return { provider: 'manual' };
  if (payment.razorpayPaymentId.startsWith('mock_pay_')) {
    return { provider: 'mock', refundId: `mock_rfnd_${randomBytes(8).toString('hex')}` };
  }
  const refund = await razorpay.refund(payment.razorpayPaymentId, {
    amountPaise: amount * 100,
    notes,
    ...(key && { idempotencyKey: key }),
  });
  return { provider: 'razorpay', refundId: refund.id };
}

/** Once everything paid for a cancelled item is back with the patient, the item itself says "refunded". */
async function settleItem(purpose: PaymentPurpose, referenceId: string) {
  const handler = payableHandler(purpose);
  if (!handler.markRefunded || (await handler.describe(referenceId))?.worth !== 0) return;
  const payments = await paymentRepository.paidFor(purpose, referenceId);
  const paid = payments.reduce((total, p) => total + shareOf(p, purpose, referenceId), 0);
  const back = payments.reduce(
    (total, p) => total + sum(givenFor(p, purpose, referenceId).filter((r) => r.status === 'done')),
    0,
  );
  if (paid > 0 && back >= paid) await handler.markRefunded(referenceId);
}

/** Asks the gateway for a refund that is already written down, and records the answer. */
async function process(payment: Payment, refund: PaymentRefund) {
  const now = () => new Date();
  try {
    const sent = await sendBack(
      payment,
      refund.amount,
      { refundId: refund._id.toString() },
      refund._id.toString(),
    );
    if (sent.provider === 'manual') {
      await paymentRepository.updateRefund(payment._id, refund._id, ['processing'], { status: 'manual' });
      return;
    }
    await paymentRepository.updateRefund(payment._id, refund._id, ['processing'], {
      status: 'done',
      gatewayRefundId: sent.refundId!,
      processedAt: now(),
    });
    await settleItem(refund.purpose, refund.referenceId.toString());
  } catch (err) {
    logger.warn({ err, paymentId: payment._id.toString(), refundId: refund._id.toString() }, 'Refund failed');
    await paymentRepository.updateRefund(payment._id, refund._id, ['processing'], {
      status: 'failed',
      failureReason: err instanceof Error ? err.message.slice(0, 200) : 'Failed',
    });
  }
}

export const refunds = {
  /**
   * A second payment for something already paid: all of it goes back. The refund is written down in
   * the same step that settles the payment, so it can never be left owing with nobody told. Returns
   * false when the payment was settled already.
   */
  async whole(payment: Payment, from: Payment['status'][], update: Partial<Payment> = {}) {
    const now = new Date();
    const refund: PaymentRefund = {
      _id: new Types.ObjectId(),
      purpose: payment.purpose,
      referenceId: payment.referenceId,
      amount: payment.amount,
      label: payment.description,
      reason: 'Already paid another way',
      status: 'processing',
      createdAt: now,
      triedAt: now,
    };
    const due = await paymentRepository.settleAsRefund(payment._id, from, update, refund);
    if (!due) return false;
    await process(due, refund);
    return true;
  },

  /**
   * Gives back whatever was paid for an item above what it is worth now: after it, or one of its
   * tests, was cancelled, and when a payment arrives for something cancelled meanwhile. Safe to call
   * any number of times, from anywhere: the amount is worked out from what was paid and already
   * given back, and written down before the gateway is asked.
   */
  async excess(
    purpose: PaymentPurpose,
    referenceId: string,
    { label, reason }: { label: string; reason?: string },
  ) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const worth = (await payableHandler(purpose).describe(referenceId))?.worth;
      if (worth === undefined) return 0;
      const payments = await paymentRepository.paidFor(purpose, referenceId);
      const held = payments.map(
        (p) => shareOf(p, purpose, referenceId) - sum(givenFor(p, purpose, referenceId)),
      );
      const excess = held.reduce((total, n) => total + n, 0) - worth;
      if (excess <= 0) return 0;

      // The latest payment first: an item paid twice gets the second one back.
      const last = held.findLastIndex((n) => n > 0);
      const payment = payments[last]!;
      const amount = Math.min(excess, held[last]!);
      const now = new Date();
      const refund: PaymentRefund = {
        _id: new Types.ObjectId(),
        purpose,
        referenceId: new Types.ObjectId(referenceId),
        amount,
        label,
        ...(reason && { reason }),
        status: 'processing',
        createdAt: now,
        triedAt: now,
      };
      if (!(await paymentRepository.addRefund(payment, refund))) continue;
      await process(payment, refund);
      if (amount < excess) await this.excess(purpose, referenceId, { label, reason });
      return excess;
    }
    throw AppError.conflict('This payment is being changed, please try again');
  },

  /** Staff: try a refund the gateway refused (or one cut short) again. */
  async retry(payment: Payment, refundId: string) {
    const refund = payment.refunds?.find((r) => r._id.toString() === refundId);
    if (!refund) throw AppError.notFound('Refund not found');
    const again = { status: 'processing' as const, triedAt: new Date() };
    const moved =
      (await paymentRepository.updateRefund(payment._id, refund._id, ['failed'], again)) ||
      (await paymentRepository.updateRefund(payment._id, refund._id, ['processing'], again, {
        triedBefore: new Date(Date.now() - STUCK_AFTER_MS),
      }));
    if (!moved) throw AppError.badRequest('Only a failed refund can be tried again');
    await process(payment, refund);
  },

  /** Staff: the money was handed back, or paid back another way after the gateway refused. */
  async complete(payment: Payment, refundId: string, actor: AuthUser, reference?: string) {
    const refund = payment.refunds?.find((r) => r._id.toString() === refundId);
    if (!refund) throw AppError.notFound('Refund not found');
    const moved = await paymentRepository.updateRefund(payment._id, refund._id, ['manual', 'failed'], {
      status: 'done',
      processedAt: new Date(),
      completedBy: new Types.ObjectId(actor.id),
      ...(reference && { reference }),
    });
    if (!moved) throw AppError.conflict('This refund was already given back');
    await settleItem(refund.purpose, refund.referenceId.toString());
  },
};
