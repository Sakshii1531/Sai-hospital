import { Router, type Request, type Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { dashboardService } from './dashboard.service.js';
import { overviewQuerySchema, type OverviewQuery } from './dashboard.validators.js';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/overview',
  authenticate,
  requirePermission('dashboard.view'),
  validate({ query: overviewQuerySchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await dashboardService.overview(req.query as unknown as OverviewQuery));
  },
);
