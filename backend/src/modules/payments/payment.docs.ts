import type { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  CheckoutSchema,
  checkoutSchema,
  counterPaymentSchema,
  listPaymentsQuerySchema,
  myPaymentsQuerySchema,
  PaymentConfigSchema,
  PaymentSchema,
  revenueQuerySchema,
  RevenueSchema,
  verifyPaymentSchema,
} from './payment.validators.js';

export function registerPaymentDocs() {
  const Payment = registry.register('Payment', PaymentSchema);
  const Config = registry.register('PaymentConfig', PaymentConfigSchema);
  const Checkout = registry.register('Checkout', CheckoutSchema);
  const Revenue = registry.register('Revenue', RevenueSchema);
  const CheckoutRequest = registry.register('CheckoutRequest', checkoutSchema);
  const VerifyRequest = registry.register('VerifyPaymentRequest', verifyPaymentSchema);
  const CounterRequest = registry.register('CounterPaymentRequest', counterPaymentSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const tags = ['Payments'];

  registry.registerPath({
    method: 'get',
    path: '/payments/config',
    tags,
    summary: 'Whether online payment is on, and the public Razorpay key',
    security,
    responses: { 200: successResponse(Config) },
  });
  registry.registerPath({
    method: 'post',
    path: '/payments/checkout',
    tags,
    summary: 'Start an online payment for an appointment, membership or lab order (patient)',
    security,
    request: { body: json(CheckoutRequest) },
    responses: { 201: successResponse(Checkout), 400: errorResponses[400], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/payments/verify',
    tags,
    summary: "Confirm a payment with Razorpay Checkout's signed response (patient)",
    security,
    request: { body: json(VerifyRequest) },
    responses: { 200: successResponse(Payment), 400: errorResponses[400], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/payments/webhook',
    tags,
    summary: 'Razorpay webhook (payment.captured, order.paid, payment.failed)',
    description: 'Authenticated by the X-Razorpay-Signature header, not a user token.',
    responses: { 200: { description: 'Received' }, 400: errorResponses[400] },
  });
  registry.registerPath({
    method: 'post',
    path: '/payments/counter',
    tags,
    summary: 'Record a cash / card / UPI payment taken at the counter (admin)',
    security,
    request: { body: json(CounterRequest) },
    responses: { 201: successResponse(Payment), 400: errorResponses[400], 409: errorResponses[409] },
  });
  registry.registerPath({
    method: 'get',
    path: '/payments/mine',
    tags,
    summary: "The signed-in patient's receipts",
    security,
    request: { query: myPaymentsQuerySchema },
    responses: { 200: paginatedResponse(Payment) },
  });
  registry.registerPath({
    method: 'get',
    path: '/payments',
    tags,
    summary: 'All payments with filters (admin)',
    security,
    request: { query: listPaymentsQuerySchema },
    responses: { 200: paginatedResponse(Payment), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'get',
    path: '/payments/revenue',
    tags,
    summary: 'Money received between two dates (default today), by method and purpose (admin)',
    security,
    request: { query: revenueQuerySchema },
    responses: { 200: successResponse(Revenue), 403: errorResponses[403] },
  });
}
