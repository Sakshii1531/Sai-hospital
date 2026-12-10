import { Router, type Request, type Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { reportsService } from './reports.service.js';
import {
  exportParamsSchema,
  reportQuerySchema,
  type ExportDataset,
  type ReportQuery,
} from './reports.validators.js';

/** Admin reports: a summary for a date range, and CSV exports of the underlying rows. */
export const reportsRouter = Router();

reportsRouter.use(authenticate, requirePermission('reports.view'));

reportsRouter.get('/summary', validate({ query: reportQuerySchema }), async (req: Request, res: Response) => {
  sendSuccess(res, await reportsService.summary(req.query as unknown as ReportQuery));
});

reportsRouter.get(
  '/export/:dataset.csv',
  validate({ params: exportParamsSchema, query: reportQuerySchema }),
  async (req: Request, res: Response) => {
    const { fileName, csv } = await reportsService.exportCsv(
      req.params.dataset as ExportDataset,
      req.query as unknown as ReportQuery,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(csv);
  },
);
