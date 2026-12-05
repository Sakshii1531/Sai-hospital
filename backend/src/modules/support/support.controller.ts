import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { supportService, type ChatRequester } from './support.service.js';
import type {
  ListConversationsQuery,
  MessagesQuery,
  SendMessageInput,
  StartChatInput,
  UpdateConversationInput,
} from './support.validators.js';

/** The signed-in user (if any) plus a guest's chat token header. */
const requester = (req: Request): ChatRequester => ({
  user: req.user,
  token: req.get('x-chat-token') ?? undefined,
});

export const supportController = {
  async start(req: Request, res: Response) {
    sendSuccess(res, await supportService.start(req.body as StartChatInput, req.user), { status: 201 });
  },
  async mine(req: Request, res: Response) {
    sendSuccess(res, await supportService.mine(currentUser(req)));
  },
  async get(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await supportService.get(id, requester(req)));
  },
  async messages(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(
      res,
      await supportService.messages(id, req.query as unknown as MessagesQuery, requester(req)),
    );
  },
  async send(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await supportService.send(id, (req.body as SendMessageInput).body, requester(req)), {
      status: 201,
    });
  },
  async list(req: Request, res: Response) {
    const { items, meta } = await supportService.list(req.query as unknown as ListConversationsQuery);
    sendSuccess(res, items, { meta });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await supportService.update(id, req.body as UpdateConversationInput, requester(req)));
  },
  async unread(_req: Request, res: Response) {
    sendSuccess(res, await supportService.unread());
  },
};
