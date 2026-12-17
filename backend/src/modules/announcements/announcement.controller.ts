import type { Request, Response } from 'express';

import { isAdminRequest } from '../../core/auth/access.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { announcementService } from './announcement.service.js';
import type {
  CreateAnnouncementInput,
  ListAnnouncementsQuery,
  ReorderAnnouncementsInput,
  UpdateAnnouncementInput,
} from './announcement.validators.js';

/** Staff who manage website content see every item; everyone else what is live now. */
const manages = (req: Request) => isAdminRequest(req) && hasPermissions(req.user!, ['content.manage']);

export const announcementController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListAnnouncementsQuery;
    const all = manages(req) && query.scope === 'all';
    const { items, meta } = await announcementService.list(query, { all });
    sendSuccess(res, items, { meta });
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await announcementService.getById(id, { liveOnly: !manages(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await announcementService.create(req.body as CreateAnnouncementInput), { status: 201 });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await announcementService.update(id, req.body as UpdateAnnouncementInput));
  },
  async setImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await announcementService.setImage(id, req.file));
  },
  async removeImage(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await announcementService.removeImage(id));
  },
  async remove(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    await announcementService.remove(id);
    res.status(204).end();
  },
  async reorder(req: Request, res: Response) {
    sendSuccess(res, await announcementService.reorder(req.body as ReorderAnnouncementsInput));
  },
};
