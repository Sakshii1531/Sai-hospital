import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, authorize } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { appointmentController } from './appointment.controller.js';
import {
  availabilityQuerySchema,
  bookAppointmentSchema,
  cancelAppointmentSchema,
  listAppointmentsQuerySchema,
  myAppointmentsQuerySchema,
  rescheduleAppointmentSchema,
  updateAppointmentStatusSchema,
} from './appointment.validators.js';

export const appointmentRouter = Router();

appointmentRouter.use(authenticate);

appointmentRouter.get(
  '/availability',
  validate({ query: availabilityQuerySchema }),
  appointmentController.availability,
);
appointmentRouter.get(
  '/mine',
  authorize('patient'),
  validate({ query: myAppointmentsQuerySchema }),
  appointmentController.listMine,
);
appointmentRouter.post(
  '/',
  authorize('patient', 'admin'),
  validate({ body: bookAppointmentSchema }),
  appointmentController.book,
);
appointmentRouter.get(
  '/',
  authorize('admin'),
  validate({ query: listAppointmentsQuerySchema }),
  appointmentController.list,
);
appointmentRouter.get('/:id', validate({ params: idParamsSchema }), appointmentController.getById);
appointmentRouter.post(
  '/:id/cancel',
  authorize('patient'),
  validate({ params: idParamsSchema, body: cancelAppointmentSchema }),
  appointmentController.cancel,
);
appointmentRouter.post(
  '/:id/reschedule',
  authorize('patient', 'admin'),
  validate({ params: idParamsSchema, body: rescheduleAppointmentSchema }),
  appointmentController.reschedule,
);
appointmentRouter.patch(
  '/:id/status',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateAppointmentStatusSchema }),
  appointmentController.updateStatus,
);
