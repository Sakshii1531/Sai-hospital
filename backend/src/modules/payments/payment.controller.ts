import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { billService } from './payment.bills.js';
import { paymentService } from './payment.service.js';
import type {
  CheckoutInput,
  CompleteRefundInput,
  CreateBillInput,
  CounterPaymentInput,
  ItemInvoiceQuery,
  ListPaymentsQuery,
  MockCompleteInput,
  MyPaymentsQuery,
  PayableQuery,
  RefundParams,
  RevenueQuery,
  VerifyPaymentInput,
} from './payment.validators.js';

function sendPdf(res: Response, { fileName, pdf }: { fileName: string; pdf: Buffer }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(pdf);
}

export const paymentController = {
  config(_req: Request, res: Response) {
    sendSuccess(res, paymentService.config());
  },
  async checkout(req: Request, res: Response) {
    sendSuccess(res, await paymentService.checkout(req.body as CheckoutInput, currentUser(req)), {
      status: 201,
    });
  },
  async createBill(req: Request, res: Response) {
    sendSuccess(res, await billService.create(req.body as CreateBillInput, currentUser(req).id), {
      status: 201,
    });
  },
  async payable(req: Request, res: Response) {
    sendSuccess(res, await paymentService.payable(req.query as unknown as PayableQuery, currentUser(req)));
  },
  async getMine(req: Request, res: Response) {
    sendSuccess(res, await paymentService.getMine(String(req.params.id), currentUser(req)));
  },
  async receipt(req: Request, res: Response) {
    sendPdf(res, await paymentService.receipt(String(req.params.id), currentUser(req)));
  },
  async itemInvoice(req: Request, res: Response) {
    sendPdf(res, await paymentService.invoiceFor(req.query as unknown as ItemInvoiceQuery, currentUser(req)));
  },
  async completeRefund(req: Request, res: Response) {
    sendSuccess(
      res,
      await paymentService.completeRefund(
        req.params as RefundParams,
        req.body as CompleteRefundInput,
        currentUser(req),
      ),
    );
  },
  async retryRefund(req: Request, res: Response) {
    sendSuccess(res, await paymentService.retryRefund(req.params as RefundParams));
  },
  async completeMock(req: Request, res: Response) {
    sendSuccess(
      res,
      await paymentService.completeMock(
        String(req.params.id),
        req.body as MockCompleteInput,
        currentUser(req),
      ),
    );
  },
  async verify(req: Request, res: Response) {
    sendSuccess(res, await paymentService.verify(req.body as VerifyPaymentInput, currentUser(req)));
  },
  async webhook(req: Request, res: Response) {
    const signature = req.headers['x-razorpay-signature'];
    await paymentService.handleWebhook(
      Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
      typeof signature === 'string' ? signature : undefined,
    );
    res.json({ received: true });
  },
  async recordCounter(req: Request, res: Response) {
    sendSuccess(res, await paymentService.recordCounter(req.body as CounterPaymentInput, currentUser(req)), {
      status: 201,
    });
  },
  async list(req: Request, res: Response) {
    const { items, meta } = await paymentService.list(req.query as unknown as ListPaymentsQuery);
    sendSuccess(res, items, { meta });
  },
  async listMine(req: Request, res: Response) {
    const { items, meta } = await paymentService.listMine(
      currentUser(req).id,
      req.query as unknown as MyPaymentsQuery,
    );
    sendSuccess(res, items, { meta });
  },
  async revenue(req: Request, res: Response) {
    sendSuccess(res, await paymentService.revenue(req.query as unknown as RevenueQuery));
  },
};
