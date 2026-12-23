/**
 * Gives payments that still have an old long number (RCPT-20261209-32A03D) a short one
 * (INV/26-27/0001), oldest first, in the financial year they were paid. Payments never paid
 * (abandoned or failed) get no number, as new ones don't.
 *   npm run migrate:invoice-numbers
 * Safe to run repeatedly: payments that already have a short number are left alone.
 */
import { randomBytes } from 'node:crypto';

import { env } from '../src/config/env.js';
import { hospitalToday } from '../src/core/time/hospital-time.js';
import { connectDatabase, disconnectDatabase } from '../src/infra/database.js';
import { PaymentModel } from '../src/modules/payments/payment.model.js';
import { newReceiptNo } from '../src/modules/payments/payment.service.js';

await connectDatabase(env.MONGODB_URI);
try {
  const old = await PaymentModel.find(
    { receiptNo: /^RCPT-/ },
    { receiptNo: 1, status: 1, paidAt: 1, createdAt: 1 },
  )
    .sort({ paidAt: 1, createdAt: 1 })
    .lean()
    .exec();
  for (const p of old) {
    const paid = p.status === 'paid' || p.status === 'refund_due';
    const receiptNo = paid
      ? await newReceiptNo(hospitalToday(p.paidAt ?? p.createdAt))
      : `PENDING-${randomBytes(8).toString('hex')}`;
    await PaymentModel.updateOne({ _id: p._id, receiptNo: p.receiptNo }, { receiptNo }).exec();
    process.stdout.write(`${p.receiptNo} → ${receiptNo}\n`);
  }
  process.stdout.write(`Renumbered ${old.length} payment(s).\n`);
} finally {
  await disconnectDatabase();
}
