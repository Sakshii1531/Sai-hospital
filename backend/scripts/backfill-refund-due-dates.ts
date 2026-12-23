/**
 * Payments received twice for one item were once saved (as "refund due") without the date the
 * money came in, so reports by date missed them. This gives each the time it was last updated,
 * which is when it became refund due, i.e. when the money arrived.
 *   npm run migrate:refund-due-dates
 * Safe to run repeatedly: payments that have a date are left alone.
 */
import { env } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/infra/database.js';
import { PaymentModel } from '../src/modules/payments/payment.model.js';

await connectDatabase(env.MONGODB_URI);
try {
  const undated = await PaymentModel.find(
    { status: 'refund_due', paidAt: { $exists: false } },
    { receiptNo: 1, updatedAt: 1 },
  )
    .lean()
    .exec();
  for (const p of undated) {
    // `timestamps: false`: setting the date must not move updatedAt, the date it is set from.
    await PaymentModel.updateOne(
      { _id: p._id, paidAt: { $exists: false } },
      { $set: { paidAt: p.updatedAt } },
      { timestamps: false },
    ).exec();
    process.stdout.write(`${p.receiptNo}: paid ${p.updatedAt.toISOString()}\n`);
  }
  process.stdout.write(`Dated ${undated.length} payment(s).\n`);
} finally {
  await disconnectDatabase();
}
