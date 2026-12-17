import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser, hasPermissions } from '../../core/middleware/authenticate.js';
import { patientReviewService } from './patient-review.service.js';
import { reviewService } from './review.service.js';
import type {
  CreateReviewInput,
  EditReviewInput,
  ListReviewsQuery,
  ReorderReviewsInput,
  UpdateReviewInput,
  WriteReviewInput,
} from './review.validators.js';

/** Staff who manage the website's content see every review and its details; everyone else, the shown ones. */
const managesContent = (req: Request) => Boolean(req.user && hasPermissions(req.user, ['content.manage']));

export const reviewController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListReviewsQuery;
    const staff = managesContent(req);
    const { items, meta } = await reviewService.list(
      staff ? query : { page: query.page, limit: query.limit, search: query.search, isActive: true },
      { details: staff },
    );
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    const staff = managesContent(req);
    sendSuccess(res, await reviewService.getById(id, { activeOnly: !staff, details: staff }));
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

  // Patients and their own reviews
  async mine(req: Request, res: Response) {
    sendSuccess(res, await patientReviewService.mine(currentUser(req).id));
  },
  async write(req: Request, res: Response) {
    sendSuccess(res, await patientReviewService.write(currentUser(req).id, req.body as WriteReviewInput), {
      status: 201,
    });
  },
  async edit(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await patientReviewService.edit(currentUser(req).id, id, req.body as EditReviewInput));
  },
};
