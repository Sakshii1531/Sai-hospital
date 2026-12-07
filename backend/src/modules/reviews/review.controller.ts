import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { reviewService } from './review.service.js';
import type { CreateReviewInput, ListReviewsQuery, ReorderReviewsInput, UpdateReviewInput } from './review.validators.js';

export const reviewController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListReviewsQuery;
    const { items, meta } = await reviewService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await reviewService.getById(id, { activeOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await reviewService.create(req.body as CreateReviewInput), { status: 201 });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await reviewService.update(id, req.body as UpdateReviewInput));
  },
  async remove(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    await reviewService.remove(id);
    res.status(204).end();
  },
  async reorder(req: Request, res: Response) {
    sendSuccess(res, await reviewService.reorder(req.body as ReorderReviewsInput));
  },
};
