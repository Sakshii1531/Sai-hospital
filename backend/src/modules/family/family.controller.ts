import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { familyService } from './family.service.js';
import type { CreateFamilyMemberInput, UpdateFamilyMemberInput } from './family.validators.js';

export const familyController = {
  async list(req: Request, res: Response) {
    sendSuccess(res, await familyService.listMine(currentUser(req).id));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await familyService.create(currentUser(req).id, req.body as CreateFamilyMemberInput), {
      status: 201,
    });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(
      res,
      await familyService.update(currentUser(req).id, id, req.body as UpdateFamilyMemberInput),
    );
  },
  async remove(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    await familyService.remove(currentUser(req).id, id);
    res.status(204).end();
  },
};
