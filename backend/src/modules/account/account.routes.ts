import { Router } from 'express';

import { authenticate, authorize } from '../../core/middleware/authenticate.js';
import { authRateLimiter } from '../../core/middleware/security.js';
import { validate } from '../../core/middleware/validate.js';
import { accountController } from './account.controller.js';
import { deleteAccountSchema } from './account.validators.js';

/** A patient's own account: deleting it. */
export const accountRouter = Router();

accountRouter.use(authenticate, authorize('patient'));
accountRouter.get('/deletion-check', accountController.deletionCheck);
accountRouter.post('/delete/code', authRateLimiter, accountController.sendDeletionCode);
accountRouter.post(
  '/delete',
  authRateLimiter,
  validate({ body: deleteAccountSchema }),
  accountController.deleteAccount,
);
