import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { faqService } from './faq.service.js';
import type { CreateFaqInput, ListFaqsQuery, ReorderFaqsInput, UpdateFaqInput } from './faq.validators.js';

export const faqController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListFaqsQuery;
    const { items, meta } = await faqService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await faqService.getById(id, { activeOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await faqService.create(req.body as CreateFaqInput), { status: 201 });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await faqService.update(id, req.body as UpdateFaqInput));
  },
  async remove(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    await faqService.remove(id);
    res.status(204).end();
  },
  async reorder(req: Request, res: Response) {
    sendSuccess(res, await faqService.reorder(req.body as ReorderFaqsInput));
  },
};
