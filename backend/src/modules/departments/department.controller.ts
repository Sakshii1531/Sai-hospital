import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { departmentService } from './department.service.js';
import type {
  CreateDepartmentInput,
  ListDepartmentsQuery,
  UpdateDepartmentInput,
} from './department.validators.js';

export const departmentController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListDepartmentsQuery;
    const { items, meta } = await departmentService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await departmentService.getById(id, { activeOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await departmentService.create(req.body as CreateDepartmentInput), { status: 201 });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await departmentService.update(id, req.body as UpdateDepartmentInput));
  },
};
