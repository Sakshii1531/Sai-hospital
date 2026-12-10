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

const zeroes = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

export const paymentRepository = {
  ...crudRepository(PaymentModel, { populate }),

  findByOrderId(razorpayOrderId: string) {
    return PaymentModel.findOne({ razorpayOrderId }).lean<Payment>().exec();
  },

  /** Moves a pending payment to paid. Returns null if it was not pending (already settled). */
  settle(id: Types.ObjectId, update: Partial<Payment>) {
    return PaymentModel.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { ...update, status: 'paid', paidAt: new Date() },
      { new: true },
    )
      .lean<Payment>()
      .exec();
  },

  setStatus(id: Types.ObjectId, from: Payment['status'], update: Partial<Payment>) {
    return PaymentModel.updateOne({ _id: id, status: from }, update).exec();
  },

  async revenue(match: { from: Date; to: Date; branchId?: string }) {
    const rows = await PaymentModel.aggregate<{
      _id: { method: PaymentMethod; purpose: PaymentPurpose };
      total: number;
      count: number;
    }>([
      {
        $match: {
          status: 'paid',
          paidAt: { $gte: match.from, $lt: match.to },
          ...(match.branchId && { branchId: new Types.ObjectId(match.branchId) }),
        },
      },
      {
        $group: {
          _id: { method: '$method', purpose: '$purpose' },
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]).exec();

    const byMethod = zeroes(PAYMENT_METHODS);
    const byPurpose = zeroes(PAYMENT_PURPOSES);
    let total = 0;
    let count = 0;
    for (const row of rows) {
      byMethod[row._id.method] += row.total;
      byPurpose[row._id.purpose] += row.total;
      total += row.total;
      count += row.count;
    }
    return { total, count, byMethod, byPurpose };
  },
};
