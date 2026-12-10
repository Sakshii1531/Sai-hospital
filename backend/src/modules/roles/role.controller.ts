import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { roleService } from './role.service.js';
import type { CreateRoleInput, UpdateRoleInput } from './role.validators.js';

export const roleController = {
  permissions(_req: Request, res: Response) {
    sendSuccess(res, roleService.catalogue());
  },

  async list(_req: Request, res: Response) {
    sendSuccess(res, await roleService.list());
  },

  async getById(req: Request, res: Response) {
    sendSuccess(res, await roleService.getById((req.params as IdParams).id));
  },

  async create(req: Request, res: Response) {
    const role = await roleService.create(req.body as CreateRoleInput, currentUser(req).permissions);
    sendSuccess(res, role, { status: 201 });
  },

  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await roleService.update(id, req.body as UpdateRoleInput, currentUser(req).permissions));
  },

  async remove(req: Request, res: Response) {
    await roleService.remove((req.params as IdParams).id);
    res.status(204).end();
  },
};
