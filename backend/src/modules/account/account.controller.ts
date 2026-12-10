import type { Request, Response } from 'express';

import { sendNoContent, sendSuccess } from '../../core/http/response.js';
import { currentUser } from '../../core/middleware/authenticate.js';
import { accountService } from './account.service.js';
import type { DeleteAccountInput } from './account.validators.js';

export const accountController = {
  async deletionCheck(req: Request, res: Response) {
    sendSuccess(res, await accountService.deletionCheck(currentUser(req).id));
  },
  async sendDeletionCode(req: Request, res: Response) {
    sendSuccess(res, await accountService.sendDeletionCode(currentUser(req).id));
  },
  async deleteAccount(req: Request, res: Response) {
    await accountService.deleteAccount(currentUser(req).id, req.body as DeleteAccountInput);
    sendNoContent(res);
  },
};
