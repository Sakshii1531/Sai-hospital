import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { inboxController } from './inbox.controller.js';
import {
  deliveriesQuerySchema,
  myInboxQuerySchema,
  subscribePushSchema,
  unsubscribePushSchema,
} from './inbox.validators.js';

/** Mounted at /inbox: every signed-in user's notifications. */
export const inboxRouter = Router();

inboxRouter.use(authenticate);
inboxRouter.get('/', validate({ query: myInboxQuerySchema }), inboxController.listMine);
inboxRouter.get('/unread-count', inboxController.unreadCount);
inboxRouter.post('/read-all', inboxController.markAllRead);
// Notifications on this phone or computer (Web Push).
inboxRouter.get('/push', inboxController.pushConfig);
inboxRouter.post('/push/subscribe', validate({ body: subscribePushSchema }), inboxController.subscribePush);
inboxRouter.post(
  '/push/unsubscribe',
  validate({ body: unsubscribePushSchema }),
  inboxController.unsubscribePush,
);
inboxRouter.get(
  '/deliveries',
  requirePermission('settings.manage'),
  validate({ query: deliveriesQuerySchema }),
  inboxController.deliveries,
);
inboxRouter.post('/:id/read', validate({ params: idParamsSchema }), inboxController.markRead);
inboxRouter.post(
  '/:id/retry',
  requirePermission('settings.manage'),
  validate({ params: idParamsSchema }),
  inboxController.retry,
);
