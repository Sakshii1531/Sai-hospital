import { createHmac, timingSafeEqual } from 'node:crypto';

import { env } from '../config/env.js';
import { AppError } from '../core/errors.js';
import { logger } from '../core/logger.js';

/**
 * Minimal Razorpay client (Orders API + signature checks) over fetch, so there is no SDK to keep
 * up to date. Amounts are in paise. Docs: https://razorpay.com/docs/api/orders/
 */

export const isRazorpayConfigured = () => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

function credentials() {
  if (!isRazorpayConfigured())
    throw new AppError(503, 'BAD_REQUEST', 'Online payment is not available right now');
  return { keyId: env.RAZORPAY_KEY_ID!, secret: env.RAZORPAY_KEY_SECRET! };
}

const hmacHex = (secret: string, payload: string | Buffer) =>
  createHmac('sha256', secret).update(payload).digest('hex');

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export const razorpay = {
  get keyId() {
    return env.RAZORPAY_KEY_ID ?? null;
  },

  async createOrder(input: { amountPaise: number; receipt: string; notes?: Record<string, string> }) {
    const { keyId, secret } = credentials();
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}`,
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: 'INR',
        receipt: input.receipt,
        notes: input.notes,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      logger.error(
        { status: response.status, body: await response.text() },
        'Razorpay order creation failed',
      );
      throw new AppError(502, 'INTERNAL_ERROR', 'Could not start the payment. Please try again.');
    }
    return (await response.json()) as RazorpayOrder;
  },

  /**
   * The payment attempts made on an order (each failed try, and the one that went through).
   * https://razorpay.com/docs/api/orders/fetch-payments/
   */
  async orderPayments(orderId: string) {
    const { keyId, secret } = credentials();
    const response = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`,
      {
        headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) {
      logger.error({ status: response.status, body: await response.text() }, 'Razorpay order lookup failed');
      throw new Error(`Razorpay order lookup failed (${response.status})`);
    }
    const { items } = (await response.json()) as { items: { id: string; status: string }[] };
    return items;
  },

  /** Refunds (part of) a captured payment. https://razorpay.com/docs/api/refunds/ */
  async refund(
    paymentId: string,
    input: {
      amountPaise: number;
      notes?: Record<string, string>;
      /** Asking twice with the same key refunds once. */ idempotencyKey?: string;
    },
  ) {
    const { keyId, secret } = credentials();
    const response = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(input.idempotencyKey && { 'X-Refund-Idempotency': input.idempotencyKey }),
          Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}`,
        },
        body: JSON.stringify({ amount: input.amountPaise, notes: input.notes }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) {
      const body = await response.text();
      logger.error({ status: response.status, body }, 'Razorpay refund failed');
      throw new Error(`Razorpay refund failed (${response.status})`);
    }
    return (await response.json()) as { id: string; status: string; amount: number };
  },

  /** Checkout success callback: signature = HMAC(order_id|payment_id, key secret). */
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string) {
    return safeEqualHex(hmacHex(credentials().secret, `${orderId}|${paymentId}`), signature);
  },

  /** Webhooks: signature = HMAC(raw body, webhook secret). */
  verifyWebhookSignature(rawBody: Buffer, signature: string) {
    if (!env.RAZORPAY_WEBHOOK_SECRET) return false;
    return safeEqualHex(hmacHex(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
  },
};
