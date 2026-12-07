import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { userService } from './user.service.js';
import type { ListUsersQuery, UpdateProfileInput } from './user.validators.js';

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
    const { items, meta } = await userService.list(req.query as unknown as ListUsersQuery);
    sendSuccess(res, items, { meta });
  },

  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await userService.getById(id));
  },
};
