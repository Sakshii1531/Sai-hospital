import type { Request, Response } from 'express';

import { AppError } from '../../core/errors.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser, hasPermissions } from '../../core/middleware/authenticate.js';
import { userService } from './user.service.js';
import type { ListUsersQuery, UpdateProfileInput } from './user.validators.js';

/** Staff accounts are for users.view; the other lookups (booking, billing at the desk) see patients only. */
const seesStaff = (req: Request) => hasPermissions(currentUser(req), ['users.view']);

/** Controllers translate HTTP <-> service calls. Inputs are already validated. */
export const userController = {
  async me(req: Request, res: Response) {
    sendSuccess(res, await userService.getById(currentUser(req).id));
  },

  async updateMe(req: Request, res: Response) {
    sendSuccess(res, await userService.updateProfile(currentUser(req).id, req.body as UpdateProfileInput));
  },

  async setMyPhoto(req: Request, res: Response) {
    sendSuccess(res, await userService.setPhoto(currentUser(req).id, req.file));
  },

  async removeMyPhoto(req: Request, res: Response) {
    sendSuccess(res, await userService.removePhoto(currentUser(req).id));
  },

  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListUsersQuery;
    const { items, meta } = await userService.list(seesStaff(req) ? query : { ...query, role: 'patient' });
    sendSuccess(res, items, { meta });
  },

  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    const user = await userService.getById(id);
    if (user.role !== 'patient' && !seesStaff(req)) throw AppError.notFound('User not found');
    sendSuccess(res, user);
  },
};
