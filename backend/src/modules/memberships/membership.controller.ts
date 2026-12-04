import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { membershipService } from './membership.service.js';
import type {
  ListMembershipsQuery,
  PurchaseMembershipInput,
  SellMembershipInput,
} from './membership.validators.js';

export const membershipController = {
  async purchase(req: Request, res: Response) {
    sendSuccess(
      res,
      await membershipService.purchase(req.body as PurchaseMembershipInput, currentUser(req)),
      {
        status: 201,
      },
    );
  },
  async sell(req: Request, res: Response) {
    sendSuccess(res, await membershipService.sell(req.body as SellMembershipInput, currentUser(req)), {
      status: 201,
    });
  },
  async listMine(req: Request, res: Response) {
    sendSuccess(res, await membershipService.listMine(currentUser(req).id));
  },
  async useCheckup(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await membershipService.useFreeCheckup(id));
  },
  async list(req: Request, res: Response) {
    const { items, meta } = await membershipService.list(req.query as unknown as ListMembershipsQuery);
    sendSuccess(res, items, { meta });
  },
};
