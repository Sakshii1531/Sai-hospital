import { Router, type NextFunction, type Request, type Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import {
  authenticate,
  authorize,
  currentUser,
  optionalAuthenticate,
  requireAnyPermission,
  requirePermission,
} from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { leadService } from '../leads/index.js';
import { homeVisitService } from './home-visit.service.js';
import { homeVisitSettingsService } from './home-visit.settings.js';
import {
  bookHomeVisitSchema,
  cancelHomeVisitSchema,
  confirmHomeVisitSchema,
  homeAvailabilityQuerySchema,
  homeQuoteQuerySchema,
  linkCollectionSchema,
  listHomeVisitsQuerySchema,
  missedSchema,
  myHomeVisitsQuerySchema,
  reachedSchema,
  rescheduleHomeVisitSchema,
  serviceabilityQuerySchema,
  updateHomeVisitSettingsSchema,
  type BookHomeVisitInput,
  type CancelHomeVisitInput,
  type ConfirmHomeVisitInput,
  type HomeAvailabilityQuery,
  type HomeQuoteQuery,
  type LinkCollectionInput,
  type ListHomeVisitsQuery,
  type MissedInput,
  type MyHomeVisitsQuery,
  type ReachedInput,
  type RescheduleHomeVisitInput,
  type ServiceabilityQuery,
  type UpdateHomeVisitSettingsInput,
} from './home-visit.validators.js';

/**
 * Mounted at /home-visits. Patients book and follow their own; in the admin panel the Home visits
 * queue is for staff (home_visits.view / .manage) and for doctors (teleconsult.conduct, linked to a
 * doctor), who see and run their own. The service decides what each may do with a visit.
 */
export const homeVisitRouter = Router();

const id = (req: Request) => String(req.params.id);
const params = validate({ params: idParamsSchema });
const panel = requireAnyPermission('home_visits.view', 'home_visits.manage', 'teleconsult.conduct');
/** The patient, or the admin panel's home-visit people (the service checks whose visit it is). */
const patientOrPanel = (req: Request, res: Response, next: NextFunction) =>
  req.user?.role === 'patient' ? next() : panel(req, res, next);

// Public: visitors choose a doctor's home visit, check their PIN code and pick a time before
// signing in (at the last step of the booking form). Free and taken times only, nothing personal.
homeVisitRouter.get('/config', async (_req: Request, res: Response) => {
  sendSuccess(res, await homeVisitService.config());
});
homeVisitRouter.get(
  '/serviceability',
  validate({ query: serviceabilityQuerySchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await homeVisitService.serviceability(req.query as unknown as ServiceabilityQuery));
  },
);
homeVisitRouter.get(
  '/availability',
  optionalAuthenticate,
  // Signed in: the patient, or the panel's home-visit people (moving a visit asks for its id).
  (req: Request, res: Response, next: NextFunction) => (req.user ? patientOrPanel(req, res, next) : next()),
  validate({ query: homeAvailabilityQuerySchema }),
  async (req: Request, res: Response) => {
    const query = req.query as unknown as HomeAvailabilityQuery;
    sendSuccess(res, await homeVisitService.availability(query, req.user));
  },
);

homeVisitRouter.use(authenticate);
homeVisitRouter.get(
  '/settings',
  requireAnyPermission('home_visits.view', 'home_visits.manage'),
  async (_req: Request, res: Response) => {
    sendSuccess(res, await homeVisitSettingsService.get());
  },
);
homeVisitRouter.patch(
  '/settings',
  requirePermission('home_visits.manage'),
  validate({ body: updateHomeVisitSettingsSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await homeVisitSettingsService.update(req.body as UpdateHomeVisitSettingsInput));
  },
);
homeVisitRouter.get(
  '/quote',
  authorize('patient'),
  validate({ query: homeQuoteQuerySchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await homeVisitService.quote(req.query as unknown as HomeQuoteQuery, currentUser(req)));
  },
);
homeVisitRouter.post(
  '/',
  authorize('patient'),
  validate({ body: bookHomeVisitSchema }),
  async (req: Request, res: Response) => {
    const input = req.body as BookHomeVisitInput;
    const visit = await homeVisitService.book(input, currentUser(req));
    // Booked from the booking form: its unfinished booking now waits for this payment.
    await leadService.attachBooking(
      input.leadSessionId,
      {
        purpose: 'home_visit',
        referenceId: visit.id,
        amount: visit.pricing.total,
        ...(visit.holdExpiresAt && { holdUntil: visit.holdExpiresAt }),
        confirmed: visit.status !== 'pending_payment',
      },
      currentUser(req),
    );
    sendSuccess(res, visit, { status: 201 });
  },
);
homeVisitRouter.get(
  '/mine',
  authorize('patient'),
  validate({ query: myHomeVisitsQuerySchema }),
  async (req: Request, res: Response) => {
    const query = req.query as unknown as MyHomeVisitsQuery;
    const { items, meta } = await homeVisitService.listMine(currentUser(req).id, query);
    sendSuccess(res, items, { meta });
  },
);
homeVisitRouter.get(
  '/',
  panel,
  validate({ query: listHomeVisitsQuerySchema }),
  async (req: Request, res: Response) => {
    const query = req.query as unknown as ListHomeVisitsQuery;
    const { items, meta } = await homeVisitService.list(query, currentUser(req));
    sendSuccess(res, items, { meta });
  },
);

homeVisitRouter.get('/:id', patientOrPanel, params, async (req: Request, res: Response) => {
  sendSuccess(res, await homeVisitService.get(id(req), currentUser(req)));
});
homeVisitRouter.post(
  '/:id/cancel',
  (req: Request, res: Response, next: NextFunction) =>
    req.user?.role === 'patient' ? next() : requirePermission('home_visits.manage')(req, res, next),
  validate({ params: idParamsSchema, body: cancelHomeVisitSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await homeVisitService.cancel(id(req), req.body as CancelHomeVisitInput, currentUser(req)),
    );
  },
);
homeVisitRouter.post(
  '/:id/reschedule',
  (req: Request, res: Response, next: NextFunction) =>
    req.user?.role === 'patient' ? next() : requirePermission('home_visits.manage')(req, res, next),
  validate({ params: idParamsSchema, body: rescheduleHomeVisitSchema }),
  async (req: Request, res: Response) => {
    const input = req.body as RescheduleHomeVisitInput;
    sendSuccess(res, await homeVisitService.reschedule(id(req), input, currentUser(req)));
  },
);
homeVisitRouter.post(
  '/:id/confirm',
  requirePermission('home_visits.manage'),
  validate({ params: idParamsSchema, body: confirmHomeVisitSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(
      res,
      await homeVisitService.confirm(id(req), req.body as ConfirmHomeVisitInput, currentUser(req)),
    );
  },
);
homeVisitRouter.post('/:id/on-the-way', panel, params, async (req: Request, res: Response) => {
  sendSuccess(res, await homeVisitService.onTheWay(id(req), currentUser(req)));
});
homeVisitRouter.post(
  '/:id/reached',
  panel,
  validate({ params: idParamsSchema, body: reachedSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await homeVisitService.reached(id(req), req.body as ReachedInput, currentUser(req)));
  },
);
homeVisitRouter.post('/:id/complete', panel, params, async (req: Request, res: Response) => {
  sendSuccess(res, await homeVisitService.complete(id(req), currentUser(req)));
});
homeVisitRouter.post(
  '/:id/missed',
  panel,
  validate({ params: idParamsSchema, body: missedSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await homeVisitService.missed(id(req), req.body as MissedInput, currentUser(req)));
  },
);
homeVisitRouter.put(
  '/:id/home-collection',
  authorize('patient'),
  validate({ params: idParamsSchema, body: linkCollectionSchema }),
  async (req: Request, res: Response) => {
    const { bookingId } = req.body as LinkCollectionInput;
    sendSuccess(res, await homeVisitService.linkCollection(id(req), bookingId, currentUser(req)));
  },
);
homeVisitRouter.delete(
  '/:id/home-collection',
  authorize('patient'),
  params,
  async (req: Request, res: Response) => {
    sendSuccess(res, await homeVisitService.unlinkCollection(id(req), currentUser(req)));
  },
);
