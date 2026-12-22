import type { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  BillSchema,
  CheckoutSchema,
  checkoutSchema,
  completeRefundSchema,
  counterPaymentSchema,
  createBillSchema,
  listPaymentsQuerySchema,
  mockCompleteSchema,
  myPaymentsQuerySchema,
  itemInvoiceQuerySchema,
  payableQuerySchema,
  PayableSchema,
  paymentIdParamsSchema,
  PaymentConfigSchema,
  PaymentSchema,
  refundParamsSchema,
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
  const Payable = registry.register('Payable', PayableSchema);
  const MockCompleteRequest = registry.register('MockCompleteRequest', mockCompleteSchema);
  const Bill = registry.register('Bill', BillSchema);
  const CreateBillRequest = registry.register('CreateBillRequest', createBillSchema);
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
    path: '/payments/bills',
    tags,
    summary:
      'Group an unpaid doctor visit and lab order into one bill (patient); pay it as purpose "combined"',
    security,
    request: { body: json(CreateBillRequest) },
    responses: { 201: successResponse(Bill), 400: errorResponses[400], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/payments/payable',
    tags,
    summary: "An item's amount and whether the patient can pay it now (patient)",
    security,
    request: { query: payableQuerySchema },
    responses: { 200: successResponse(Payable), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/payments/mine/{id}',
    tags,
    summary: "One of the patient's own payments, any status (patient)",
    security,
    request: { params: paymentIdParamsSchema },
    responses: { 200: successResponse(Payment), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/payments/{id}/receipt.pdf',
    tags,
    summary: 'PDF receipt of a paid payment (patient: own only; admin: any)',
    security,
    request: { params: paymentIdParamsSchema },
    responses: {
      200: {
        description: 'The receipt as a PDF file',
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      400: errorResponses[400],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/payments/invoice.pdf',
    tags,
    summary: 'PDF invoice of a paid visit, order or membership (patient: own only; admin: any)',
    security,
    request: { query: itemInvoiceQuerySchema },
    responses: {
      200: {
        description: 'The invoice as a PDF file',
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/payments/mock/{id}/complete',
    tags,
    summary: 'Finish a payment on the mock test gateway with success or failure (patient, non-production)',
    security,
    request: { params: paymentIdParamsSchema, body: json(MockCompleteRequest) },
    responses: {
      200: successResponse(Payment),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
    },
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
  for (const [action, summary, body] of [
    [
      'complete',
      'Money handed back for a refund that could not go back online (admin)',
      completeRefundSchema,
    ],
    ['retry', 'Try a refund the gateway refused again (admin)', undefined],
  ] as const)
    registry.registerPath({
      method: 'post',
      path: `/payments/{id}/refunds/{refundId}/${action}`,
      tags,
      summary,
      security,
      request: { params: refundParamsSchema, ...(body && { body: json(body) }) },
      responses: {
        200: successResponse(Payment),
        400: errorResponses[400],
        404: errorResponses[404],
        409: errorResponses[409],
      },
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
