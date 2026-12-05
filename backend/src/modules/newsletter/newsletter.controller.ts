import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { newsletterService } from './newsletter.service.js';
import type { ListSubscribersQuery, SubscribeInput } from './newsletter.validators.js';

export const newsletterController = {
  async subscribe(req: Request, res: Response) {
    sendSuccess(res, await newsletterService.subscribe(req.body as SubscribeInput));
  },
  async list(req: Request, res: Response) {
    const { items, meta } = await newsletterService.list(req.query as unknown as ListSubscribersQuery);
    sendSuccess(res, items, { meta });
  },
  async remove(req: Request, res: Response) {
    await newsletterService.remove((req.params as IdParams).id);
    res.status(204).end();
  },
};
