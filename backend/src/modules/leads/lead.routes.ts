import { Router } from 'express';
import type { Request, Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { leadRateLimiter } from '../../core/middleware/security.js';
import { validate } from '../../core/middleware/validate.js';
import { leadService } from './lead.service.js';
import {
  listLeadsQuerySchema,
  saveLeadSchema,
  updateLeadSchema,
  type ListLeadsQuery,
  type SaveLeadInput,
  type UpdateLeadInput,
} from './lead.validators.js';

/** Mounted at /leads: the booking form saves its progress; staff follow up on unfinished bookings. */
export const leadRouter = Router();

leadRouter.use(optionalAuthenticate);

// Public: visitors start booking before they sign in.
leadRouter.put(
  '/session',
  leadRateLimiter,
  validate({ body: saveLeadSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await leadService.save(req.body as SaveLeadInput, req.user));
  },
);
leadRouter.get(
  '/',
  requirePermission('leads.view'),
  validate({ query: listLeadsQuerySchema }),
  async (req: Request, res: Response) => {
    const { items, meta } = await leadService.list(req.query as unknown as ListLeadsQuery);
    sendSuccess(res, items, { meta });
  },
);
leadRouter.patch(
  '/:id',
  requirePermission('leads.manage'),
  validate({ params: idParamsSchema, body: updateLeadSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await leadService.update(String(req.params.id), req.body as UpdateLeadInput));
  },
);
