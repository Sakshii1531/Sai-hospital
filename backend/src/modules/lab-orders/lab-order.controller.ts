import type { Request, Response } from 'express';

import { API_V1_PREFIX } from '../../config/constants.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { leadService } from '../leads/index.js';
import { labOrderService } from './lab-order.service.js';
import type {
  CancelLabOrderInput,
  CreateLabOrderInput,
  ListLabOrdersQuery,
  MyLabOrdersQuery,
  ReportParams,
  TestParams,
  UpdateLabOrderStatusInput,
} from './lab-order.validators.js';

/** This API's public base URL, as the client reached it (honours TRUST_PROXY). */
const apiBaseUrl = (req: Request) => `${req.protocol}://${req.get('host')}${API_V1_PREFIX}`;

export const labOrderController = {
  async create(req: Request, res: Response) {
    const input = req.body as CreateLabOrderInput;
    const order = await labOrderService.create(input, currentUser(req));
    await leadService.attachBooking(
      input.leadSessionId,
      {
        purpose: 'lab_order',
        referenceId: order.id,
        amount: order.total,
        holdUntil: order.holdExpiresAt,
        confirmed: order.status !== 'pending_payment',
      },
      currentUser(req),
    );
    sendSuccess(res, order, { status: 201 });
  },
  async listMine(req: Request, res: Response) {
    const { items, meta } = await labOrderService.listMine(
      currentUser(req).id,
      req.query as unknown as MyLabOrdersQuery,
    );
    sendSuccess(res, items, { meta });
  },
  async list(req: Request, res: Response) {
    const { items, meta } = await labOrderService.list(req.query as unknown as ListLabOrdersQuery);
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await labOrderService.getById(id, currentUser(req)));
  },
  async cancel(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    const { reason } = req.body as CancelLabOrderInput;
    sendSuccess(res, await labOrderService.cancelOwn(id, currentUser(req), reason));
  },
  async cancelTest(req: Request, res: Response) {
    const { id, testId } = req.params as TestParams;
    const { reason } = req.body as CancelLabOrderInput;
    sendSuccess(res, await labOrderService.cancelTest(id, testId, currentUser(req), reason));
  },
  async updateStatus(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await labOrderService.updateStatus(id, req.body as UpdateLabOrderStatusInput));
  },
  async addReport(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await labOrderService.addReport(id, req.file, currentUser(req)), { status: 201 });
  },
  async removeReport(req: Request, res: Response) {
    const { id, reportId } = req.params as ReportParams;
    sendSuccess(res, await labOrderService.removeReport(id, reportId));
  },
  async reportFile(req: Request, res: Response) {
    const { id, reportId } = req.params as ReportParams;
    const file = await labOrderService.reportFile(id, reportId, currentUser(req));
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.buffer);
  },
  async reportLink(req: Request, res: Response) {
    const { id, reportId } = req.params as ReportParams;
    sendSuccess(res, await labOrderService.reportLink(id, reportId, currentUser(req), apiBaseUrl(req)));
  },
};
