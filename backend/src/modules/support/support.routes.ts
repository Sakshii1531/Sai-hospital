import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import { isTest } from '../../config/env.js';
import { AppError, ErrorCode } from '../../core/errors.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { supportController } from './support.controller.js';
import {
  listConversationsQuerySchema,
  messagesQuerySchema,
  sendMessageSchema,
  startChatSchema,
  updateConversationSchema,
} from './support.validators.js';

/** Anyone can start a chat from the website, so keep spam in check per IP. */
const limiter = (limit: number) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => isTest || req.user?.role === 'admin',
    handler: (_req, _res, next) =>
      next(
        new AppError(429, ErrorCode.RATE_LIMITED, 'Too many messages, please wait a little and try again'),
      ),
  });

/**
 * Mounted at /support. Visitors (signed-in patients, or guests with their X-Chat-Token) chat
 * with the hospital; staff answer from the admin console.
 */
export const supportRouter = Router();

supportRouter.use(optionalAuthenticate);

// Staff
supportRouter.get(
  '/conversations',
  authorize('admin'),
  validate({ query: listConversationsQuerySchema }),
  supportController.list,
);
supportRouter.get('/unread', authorize('admin'), supportController.unread);
supportRouter.patch(
  '/conversations/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateConversationSchema }),
  supportController.update,
);

// Visitors (and staff, on a conversation they open)
supportRouter.post(
  '/conversations',
  limiter(10),
  validate({ body: startChatSchema }),
  supportController.start,
);
supportRouter.get('/conversations/mine', authorize('patient'), supportController.mine);
supportRouter.get('/conversations/:id', validate({ params: idParamsSchema }), supportController.get);
supportRouter.get(
  '/conversations/:id/messages',
  validate({ params: idParamsSchema, query: messagesQuerySchema }),
  supportController.messages,
);
supportRouter.post(
  '/conversations/:id/messages',
  limiter(60),
  validate({ params: idParamsSchema, body: sendMessageSchema }),
  supportController.send,
);
