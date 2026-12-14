import { Router, type Request, type Response } from 'express';

import { API_V1_PREFIX } from '../../config/constants.js';
import { sendSuccess } from '../../core/http/response.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, authorize, currentUser } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { visitService } from './visit.service.js';
import {
  finishVisitSchema,
  historyReportParamsSchema,
  myPrescriptionsQuerySchema,
  updateVisitSchema,
  visitFeedbackSchema,
  type FinishVisitInput,
  type MyPrescriptionsQuery,
  type UpdateVisitInput,
  type VisitFeedbackInput,
} from './visit.validators.js';

/**
 * Hospital visits, by appointment id. Who may do what depends on the visit (the patient's own, the
 * doctor's own), so the service decides; only rating is for patients alone.
 */
export const visitRouter = Router();
visitRouter.use(authenticate);

const apiBaseUrl = (req: Request) => `${req.protocol}://${req.get('host')}${API_V1_PREFIX}`;
const id = (req: Request) => String(req.params.id);
const params = validate({ params: idParamsSchema });

// Before "/:id".
visitRouter.get(
  '/prescriptions/mine',
  authorize('patient'),
  validate({ query: myPrescriptionsQuerySchema }),
  async (req: Request, res: Response) => {
    const query = req.query as unknown as MyPrescriptionsQuery;
    const { items, meta } = await visitService.myPrescriptions(currentUser(req).id, query);
    sendSuccess(res, items, { meta });
  },
);
visitRouter.get('/:id', params, async (req: Request, res: Response) => {
  sendSuccess(res, await visitService.get(id(req), currentUser(req)));
});
visitRouter.get('/:id/history', params, async (req: Request, res: Response) => {
  sendSuccess(res, await visitService.history(id(req), currentUser(req)));
});
visitRouter.get(
  '/:id/history/reports/:orderId/:reportId/link',
  validate({ params: historyReportParamsSchema }),
  async (req: Request, res: Response) => {
    const ids = req.params as { id: string; orderId: string; reportId: string };
    sendSuccess(res, await visitService.historyReport(ids, currentUser(req), apiBaseUrl(req)));
  },
);
visitRouter.post(
  '/:id/finish',
  validate({ params: idParamsSchema, body: finishVisitSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await visitService.finish(id(req), currentUser(req), req.body as FinishVisitInput));
  },
);
visitRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateVisitSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await visitService.update(id(req), currentUser(req), req.body as UpdateVisitInput));
  },
);
visitRouter.get('/:id/prescription.pdf', params, async (req: Request, res: Response) => {
  const { fileName, pdf } = await visitService.pdf(id(req), currentUser(req));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(pdf);
});
visitRouter.post(
  '/:id/feedback',
  authorize('patient'),
  validate({ params: idParamsSchema, body: visitFeedbackSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await visitService.feedback(id(req), currentUser(req), req.body as VisitFeedbackInput));
  },
);
