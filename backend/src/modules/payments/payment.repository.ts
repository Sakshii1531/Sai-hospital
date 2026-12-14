import { Types } from 'mongoose';

import { crudRepository } from '../../infra/crud-repository.js';
import {
  PAYMENT_METHODS,
  PAYMENT_PURPOSES,
  PaymentModel,
  type Payment,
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

  setStatus(id: Types.ObjectId, from: Payment['status'][], update: Partial<Payment>) {
    return PaymentModel.updateOne({ _id: id, status: { $in: from } }, update).exec();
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
