import { Router } from 'express';

import { authenticate, authorize, patientOr, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { paymentController } from './payment.controller.js';
import {
  checkoutSchema,
  completeRefundSchema,
  counterPaymentSchema,
  createBillSchema,
  itemInvoiceQuerySchema,
  listPaymentsQuerySchema,
  mockCompleteSchema,
  myPaymentsQuerySchema,
  payableQuerySchema,
  paymentIdParamsSchema,
  refundParamsSchema,
  revenueQuerySchema,
  verifyPaymentSchema,
} from './payment.validators.js';

export const paymentRouter = Router();

// Called by Razorpay's servers: no user token; authenticated by its signature over the raw body
// (app.ts keeps this path's body raw).
paymentRouter.post('/webhook', paymentController.webhook);

// Whether online payment is on, and Razorpay's public key id: shown on the public website.
paymentRouter.get('/config', paymentController.config);

paymentRouter.use(authenticate);
paymentRouter.post(
  '/checkout',
  authorize('patient'),
  validate({ body: checkoutSchema }),
  paymentController.checkout,
);
paymentRouter.post(
  '/verify',
  authorize('patient'),
  validate({ body: verifyPaymentSchema }),
  paymentController.verify,
);
paymentRouter.post(
  '/bills',
  authorize('patient'),
  validate({ body: createBillSchema }),
  paymentController.createBill,
);
paymentRouter.get(
  '/payable',
  authorize('patient'),
  validate({ query: payableQuerySchema }),
  paymentController.payable,
);
paymentRouter.post(
  '/mock/:id/complete',
  authorize('patient'),
  validate({ params: paymentIdParamsSchema, body: mockCompleteSchema }),
  paymentController.completeMock,
);
// The invoice of one item, for pages that know the visit or order but not its payment.
paymentRouter.get(
  '/invoice.pdf',
  patientOr('payments.view'),
  validate({ query: itemInvoiceQuerySchema }),
  paymentController.itemInvoice,
);
// The PDF receipt of a paid payment: a patient's own, or any for admins.
paymentRouter.get(
  '/:id/receipt.pdf',
  patientOr('payments.view'),
  validate({ params: paymentIdParamsSchema }),
  paymentController.receipt,
);
paymentRouter.get(
  '/mine/:id',
  authorize('patient'),
  validate({ params: paymentIdParamsSchema }),
  paymentController.getMine,
);
paymentRouter.get(
  '/mine',
  authorize('patient'),
  validate({ query: myPaymentsQuerySchema }),
  paymentController.listMine,
);
paymentRouter.post(
  '/counter',
  requirePermission('payments.manage'),
  validate({ body: counterPaymentSchema }),
  paymentController.recordCounter,
);
paymentRouter.post(
  '/:id/refunds/:refundId/complete',
  requirePermission('payments.manage'),
  validate({ params: refundParamsSchema, body: completeRefundSchema }),
  paymentController.completeRefund,
);
paymentRouter.post(
  '/:id/refunds/:refundId/retry',
  requirePermission('payments.manage'),
  validate({ params: refundParamsSchema }),
  paymentController.retryRefund,
);
paymentRouter.get(
  '/revenue',
  requirePermission('payments.view'),
  validate({ query: revenueQuerySchema }),
  paymentController.revenue,
);
paymentRouter.get(
  '/',
  requirePermission('payments.view'),
  validate({ query: listPaymentsQuerySchema }),
  paymentController.list,
);
