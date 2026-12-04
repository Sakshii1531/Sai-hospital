import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { branchService } from './branch.service.js';
import type { CreateBranchInput, ListBranchesQuery, UpdateBranchInput } from './branch.validators.js';

export const branchController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListBranchesQuery;
    const { items, meta } = await branchService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await branchService.getById(id, { activeOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await branchService.create(req.body as CreateBranchInput), { status: 201 });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await branchService.update(id, req.body as UpdateBranchInput));
  },
};
