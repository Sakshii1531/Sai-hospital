import type { Request, Response } from 'express';

import { sendNoContent, sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { inboxService } from './inbox.service.js';
import type {
  DeliveriesQuery,
  MyInboxQuery,
  SubscribePushInput,
  UnsubscribePushInput,
} from './inbox.validators.js';
import { pushService } from './push.service.js';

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
  pushConfig(_req: Request, res: Response) {
    sendSuccess(res, pushService.config());
  },
  async subscribePush(req: Request, res: Response) {
    await pushService.subscribe(currentUser(req), req.body as SubscribePushInput);
    sendNoContent(res);
  },
  async unsubscribePush(req: Request, res: Response) {
    await pushService.unsubscribe(currentUser(req), (req.body as UnsubscribePushInput).endpoint);
    sendNoContent(res);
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
