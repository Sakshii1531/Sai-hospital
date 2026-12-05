import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, authorize } from '../../core/middleware/authenticate.js';
import { publicFormRateLimiter } from '../../core/middleware/security.js';
import { validate } from '../../core/middleware/validate.js';
import { newsletterController } from './newsletter.controller.js';
import { listSubscribersQuerySchema, subscribeSchema } from './newsletter.validators.js';

export const newsletterRouter = Router();

// Public: the website footer's sign-up form.
newsletterRouter.post(
  '/subscribers',
  publicFormRateLimiter,
  validate({ body: subscribeSchema }),
  newsletterController.subscribe,
);
newsletterRouter.get(
  '/subscribers',
  authenticate,
  authorize('admin'),
  validate({ query: listSubscribersQuerySchema }),
  newsletterController.list,
);
newsletterRouter.delete(
  '/subscribers/:id',
  authenticate,
  authorize('admin'),
  validate({ params: idParamsSchema }),
  newsletterController.remove,
);
