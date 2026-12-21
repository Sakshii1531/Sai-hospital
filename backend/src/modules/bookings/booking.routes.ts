import { Router, type Request, type Response } from 'express';

import { sendSuccess } from '../../core/http/response.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import {
  authenticate,
  authorize,
  currentUser,
  requireAnyPermission,
  requirePermission,
} from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { leadService } from '../leads/index.js';
import { bookingService } from './booking.service.js';
import {
  createBookingSchema,
  doctorLabsQuerySchema,
  labQueueQuerySchema,
  myBookingsQuerySchema,
  type CreateBookingInput,
  type LabQueueQuery,
  type MyBookingsQuery,
} from './booking.validators.js';

/**
 * Doctor visits booked together with lab tests. Each side of the hospital has its own view: the
 * patient the whole booking, the lab its sample queue, the doctor how far their patients' tests
 * are, and the reception its arrivals (front-desk module).
 */
export const bookingRouter = Router();
bookingRouter.use(authenticate);

bookingRouter.post(
  '/',
  authorize('patient'),
  validate({ body: createBookingSchema }),
  async (req: Request, res: Response) => {
    const input = req.body as CreateBookingInput;
    const actor = currentUser(req);
    const booking = await bookingService.create(input, actor);
    // Booked here from the form: the unfinished booking follows the payment of the visit, which
    // the tests are paid with. Parts booked first already told it.
    const { appointment: a, labOrder: o } = booking;
    if (input.appointment)
      await leadService.attachBooking(
        input.leadSessionId,
        {
          purpose: 'appointment',
          referenceId: a.id,
          amount: a.fee + (o?.total ?? 0),
          ...(a.holdExpiresAt && { holdUntil: a.holdExpiresAt }),
          confirmed: a.status !== 'pending_payment' && o?.status !== 'pending_payment',
        },
        actor,
      );
    sendSuccess(res, booking, { status: 201 });
  },
);
bookingRouter.get(
  '/mine',
  authorize('patient'),
  validate({ query: myBookingsQuerySchema }),
  async (req: Request, res: Response) => {
    const { items, meta } = await bookingService.listMine(
      currentUser(req).id,
      req.query as unknown as MyBookingsQuery,
    );
    sendSuccess(res, items, { meta });
  },
);
bookingRouter.get(
  '/lab-queue',
  requirePermission('lab_orders.view'),
  validate({ query: labQueueQuerySchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await bookingService.labQueue(req.query as unknown as LabQueueQuery));
  },
);
bookingRouter.get(
  '/lab-queue/:id',
  requirePermission('lab_orders.view'),
  validate({ params: idParamsSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await bookingService.sampleCard(String(req.params.id)));
  },
);
bookingRouter.get(
  '/my-day',
  requireAnyPermission('appointments.view', 'teleconsult.conduct'),
  validate({ query: doctorLabsQuerySchema }),
  async (req: Request, res: Response) => {
    const { date, doctorId } = req.query as { date?: string; doctorId?: string };
    sendSuccess(res, await bookingService.doctorLabs(currentUser(req), date, doctorId));
  },
);
bookingRouter.get(
  '/:id',
  authorize('patient'),
  validate({ params: idParamsSchema }),
  async (req: Request, res: Response) => {
    sendSuccess(res, await bookingService.get(String(req.params.id), currentUser(req)));
  },
);
