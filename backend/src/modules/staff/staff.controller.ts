import type { Request, Response } from 'express';

import { sendNoContent, sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { staffService } from './staff.service.js';
import type {
  CreateStaffInput,
  ListStaffQuery,
  SetStaffPasswordInput,
  UpdateStaffInput,
} from './staff.validators.js';

export const staffController = {
  async list(req: Request, res: Response) {
    const { items, meta } = await staffService.list(req.query as unknown as ListStaffQuery);
    sendSuccess(res, items, { meta });
  },

  async getById(req: Request, res: Response) {
    sendSuccess(res, await staffService.getById((req.params as IdParams).id));
  },

  async create(req: Request, res: Response) {
    sendSuccess(res, await staffService.create(req.body as CreateStaffInput, currentUser(req)), {
      status: 201,
    });
  },

  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await staffService.update(id, req.body as UpdateStaffInput, currentUser(req)));
  },

  async setPassword(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    await staffService.setPassword(id, req.body as SetStaffPasswordInput, currentUser(req));
    sendNoContent(res);
  },
};
