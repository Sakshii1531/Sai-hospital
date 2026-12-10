import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { inboxService } from './inbox.service.js';
import type { DeliveriesQuery, MyInboxQuery } from './inbox.validators.js';

export const inboxController = {
  async listMine(req: Request, res: Response) {
    const { items, meta } = await inboxService.listMine(
      currentUser(req).id,
      req.query as unknown as MyInboxQuery,
    );
    sendSuccess(res, items, { meta });
  },
  async unreadCount(req: Request, res: Response) {
    sendSuccess(res, await inboxService.unreadCount(currentUser(req).id));
  },
  async markRead(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await inboxService.markRead(currentUser(req).id, id));
  },
  async markAllRead(req: Request, res: Response) {
    sendSuccess(res, await inboxService.markAllRead(currentUser(req).id));
  },
  async deliveries(req: Request, res: Response) {
    const { items, meta } = await inboxService.deliveries(req.query as unknown as DeliveriesQuery);
    sendSuccess(res, items, { meta });
  },
  async retry(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await inboxService.retry(id));
  },
};
