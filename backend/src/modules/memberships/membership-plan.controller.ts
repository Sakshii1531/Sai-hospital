import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { membershipPlanService } from './membership-plan.service.js';
import type {
  CreateMembershipPlanInput,
  ListMembershipPlansQuery,
  UpdateMembershipPlanInput,
} from './membership-plan.validators.js';

export const membershipPlanController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListMembershipPlansQuery;
    const { items, meta } = await membershipPlanService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await membershipPlanService.getById(id, { activeOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await membershipPlanService.create(req.body as CreateMembershipPlanInput), {
      status: 201,
    });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await membershipPlanService.update(id, req.body as UpdateMembershipPlanInput));
  },
};
