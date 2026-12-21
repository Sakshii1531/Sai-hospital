import type { Express } from 'express';
import request from 'supertest';

import { env } from '../../src/config/env.js';

/**
 * What a patient does right after booking in the app: pays online, here through the built-in test
 * gateway (no Razorpay keys meanwhile). App bookings with something to pay are confirmed by this.
 * Returns the payment's id.
 */
export async function payInApp(
  app: Express,
  token: string,
  purpose: 'appointment' | 'lab_order' | 'combined' | 'home_visit',
  referenceId: string,
) {
  const keys = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };
  env.RAZORPAY_KEY_ID = undefined;
  env.RAZORPAY_KEY_SECRET = undefined;
  try {
    const auth = { Authorization: `Bearer ${token}` };
    const checkout = await request(app)
      .post('/api/v1/payments/checkout')
      .set(auth)
      .send({ purpose, referenceId })
      .expect(201);
    const paymentId = checkout.body.data.paymentId as string;
    await request(app)
      .post(`/api/v1/payments/mock/${paymentId}/complete`)
      .set(auth)
      .send({ outcome: 'success' })
      .expect(200);
    return paymentId;
  } finally {
    env.RAZORPAY_KEY_ID = keys.id;
    env.RAZORPAY_KEY_SECRET = keys.secret;
  }
}

/** A patient's whole bill (a doctor visit and lab tests) paid online in one go. */
export async function payBillInApp(
  app: Express,
  token: string,
  items: { purpose: 'appointment' | 'lab_order' | 'home_collection' | 'home_visit'; referenceId: string }[],
) {
  const bill = await request(app)
    .post('/api/v1/payments/bills')
    .set({ Authorization: `Bearer ${token}` })
    .send({ items })
    .expect(201);
  return payInApp(app, token, 'combined', bill.body.data.id as string);
}
