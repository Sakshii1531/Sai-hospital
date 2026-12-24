import { Types } from 'mongoose';

import { crudRepository } from '../../infra/crud-repository.js';
import {
  PAYMENT_METHODS,
  PAYMENT_PURPOSES,
  PaymentModel,
  type Payment,
  type PaymentRefund,
  type PaymentMethod,
  type PaymentPurpose,
} from './payment.model.js';

const populate = [
  { path: 'patientId', select: 'name email phone' },
  { path: 'branchId', select: 'name' },
  { path: 'recordedBy', select: 'name' },
];

/**
 * Pipeline stages giving one `line` ({ purpose, amount }) per item a payment paid for: the
 * payment itself, or each part of a combined payment.
 */
export const splitByPart = [
  { $addFields: { line: { $ifNull: ['$parts', [{ purpose: '$purpose', amount: '$amount' }]] } } },
  { $unwind: '$line' },
];

const zeroes = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

export const paymentRepository = {
  ...crudRepository(PaymentModel, { populate }),

  findByOrderId(razorpayOrderId: string) {
    return PaymentModel.findOne({ razorpayOrderId }).lean<Payment>().exec();
  },

  /** The patient's latest online payment still open for this item and amount, on this gateway. */
  openCheckout(q: {
    patientId: string;
    purpose: PaymentPurpose;
    referenceId: string;
    amount: number;
    mock: boolean;
    since: Date;
  }) {
    const mockOrder = /^mock_order_/;
    return PaymentModel.findOne({
      patientId: q.patientId,
      purpose: q.purpose,
      referenceId: q.referenceId,
      amount: q.amount,
      method: 'online',
      status: 'pending',
      razorpayOrderId: q.mock ? mockOrder : { $exists: true, $not: mockOrder },
      createdAt: { $gte: q.since },
    })
      .sort({ createdAt: -1 })
      .lean<Payment>()
      .exec();
  },

  /** Online payments left open (nothing came in) and started before `before`: abandoned. */
  abandoned(before: Date, limit: number) {
    return PaymentModel.find({ method: 'online', status: 'pending', createdAt: { $lt: before } })
      .sort({ createdAt: 1 })
      .limit(limit)
      .lean<Payment[]>()
      .exec();
  },

  /** Deletes an abandoned payment, only if still open and untouched (no money, no invoice). */
  async removeAbandoned(id: Types.ObjectId) {
    const res = await PaymentModel.deleteOne({
      _id: id,
      status: 'pending',
      razorpayPaymentId: { $exists: false },
    }).exec();
    return res.deletedCount > 0;
  },

  /** The payment that settled an item, made for it alone or for a bill it is part of. */
  settledFor(purpose: PaymentPurpose, referenceId: string) {
    return PaymentModel.findOne({
      status: { $in: ['paid', 'refund_due'] },
      $or: [{ purpose, referenceId }, { parts: { $elemMatch: { purpose, referenceId } } }],
    })
      .sort({ status: 1, paidAt: -1 }) // "paid" before "refund_due"
      .lean<Payment>()
      .exec();
  },

  /** Every payment that was received for an item (not those already due back whole), oldest first. */
  paidFor(purpose: PaymentPurpose, referenceId: string) {
    return PaymentModel.find({
      status: 'paid',
      $or: [{ purpose, referenceId }, { parts: { $elemMatch: { purpose, referenceId } } }],
    })
      .sort({ paidAt: 1 })
      .lean<Payment[]>()
      .exec();
  },

  /** Payments with money to hand back for any of these items. */
  withManualRefunds(referenceIds: string[]) {
    return PaymentModel.find({
      refunds: { $elemMatch: { status: 'manual', referenceId: { $in: referenceIds } } },
    })
      .lean<Payment[]>()
      .exec();
  },

  /** Adds a refund, only if none was added since `payment` was read. False: read it again. */
  async addRefund(payment: Payment, refund: PaymentRefund) {
    const seen = payment.refundedAmount ?? 0;
    const res = await PaymentModel.updateOne(
      { _id: payment._id, status: 'paid', refundedAmount: seen || { $in: [0, null] } },
      { $push: { refunds: refund }, $set: { refundedAmount: seen + refund.amount } },
    ).exec();
    return res.modifiedCount > 0;
  },

  /** Moves one refund on, only if it is still in one of `from`. */
  async updateRefund(
    paymentId: Types.ObjectId,
    refundId: Types.ObjectId,
    from: PaymentRefund['status'][],
    update: Partial<PaymentRefund>,
    { triedBefore }: { triedBefore?: Date } = {},
  ) {
    const res = await PaymentModel.updateOne(
      {
        _id: paymentId,
        refunds: {
          $elemMatch: {
            _id: refundId,
            status: { $in: from },
            ...(triedBefore && { triedAt: { $lt: triedBefore } }),
          },
        },
      },
      { $set: Object.fromEntries(Object.entries(update).map(([key, value]) => [`refunds.$.${key}`, value])) },
    ).exec();
    return res.modifiedCount > 0;
  },

  /**
   * Moves an open payment to paid. Returns null if it was already settled. A failed one can still
   * be paid: Razorpay lets the patient try again on the same order after a failed attempt.
   */
  settle(id: Types.ObjectId, update: Partial<Payment>) {
    return PaymentModel.findOneAndUpdate(
      { _id: id, status: { $in: ['pending', 'failed'] } },
      { ...update, status: 'paid', paidAt: new Date() },
      { new: true },
    )
      .lean<Payment>()
      .exec();
  },

  /** Marks a payment as one to give back whole, with its refund. Null if it has moved on, or has one. */
  settleAsRefund(
    id: Types.ObjectId,
    from: Payment['status'][],
    update: Partial<Payment>,
    refund: PaymentRefund,
  ) {
    return PaymentModel.findOneAndUpdate(
      { _id: id, status: { $in: from }, 'refunds.0': { $exists: false } },
      { $set: { ...update, status: 'refund_due', refunds: [refund], refundedAmount: refund.amount } },
      { returnDocument: 'after' },
    )
      .lean<Payment>()
      .exec();
  },

  /** Second payments received before refunds were sent by themselves: still owed to the patient. */
  owedWhole(limit: number) {
    return PaymentModel.find({ status: 'refund_due', 'refunds.0': { $exists: false } })
      .sort({ paidAt: 1 })
      .limit(limit)
      .lean<Payment[]>()
      .exec();
  },

  setStatus(id: Types.ObjectId, from: Payment['status'][], update: Partial<Payment>) {
    return PaymentModel.updateOne({ _id: id, status: { $in: from } }, update).exec();
  },

  /**
   * Money given back in a period, by the day it went back. Second payments returned whole
   * (`refund_due`) are left out: they were never counted as received.
   */
  async refunded(match: { from: Date; to: Date; branchId?: string }) {
    const back = { $gte: match.from, $lt: match.to };
    const [row] = await PaymentModel.aggregate<{ total: number }>([
      {
        $match: {
          status: 'paid',
          refunds: { $elemMatch: { status: 'done', processedAt: back } },
          ...(match.branchId && { branchId: new Types.ObjectId(match.branchId) }),
        },
      },
      { $unwind: '$refunds' },
      { $match: { 'refunds.status': 'done', 'refunds.processedAt': back } },
      { $group: { _id: null, total: { $sum: '$refunds.amount' } } },
    ]).exec();
    return row?.total ?? 0;
  },

  async revenue(match: { from: Date; to: Date; branchId?: string }) {
    const paid = {
      $match: {
        status: 'paid',
        paidAt: { $gte: match.from, $lt: match.to },
        ...(match.branchId && { branchId: new Types.ObjectId(match.branchId) }),
      },
    };
    const [methodRows, purposeRows] = await Promise.all([
      PaymentModel.aggregate<{ _id: PaymentMethod; total: number; count: number }>([
        paid,
        { $group: { _id: '$method', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      ]).exec(),
      // A combined payment counts each item it paid for under that item's kind.
      PaymentModel.aggregate<{ _id: PaymentPurpose; total: number }>([
        paid,
        ...splitByPart,
        { $group: { _id: '$line.purpose', total: { $sum: '$line.amount' } } },
      ]).exec(),
    ]);

    const byMethod = zeroes(PAYMENT_METHODS);
    const byPurpose = zeroes(PAYMENT_PURPOSES);
    let total = 0;
    let count = 0;
    for (const row of methodRows) {
      byMethod[row._id] += row.total;
      total += row.total;
      count += row.count;
    }
    for (const row of purposeRows) byPurpose[row._id] += row.total;
    return { total, count, byMethod, byPurpose };
  },
};
