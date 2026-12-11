import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, authorize, patientOr, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { appointmentController } from './appointment.controller.js';
import {
  availabilityQuerySchema,
  bookAppointmentSchema,
  cancelAppointmentSchema,
  listAppointmentsQuerySchema,
  missedAppointmentsQuerySchema,
  myAppointmentsQuerySchema,
  queueBoardQuerySchema,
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
  patientOr('appointments.manage'),
  validate({ body: bookAppointmentSchema }),
  appointmentController.book,
);
appointmentRouter.get(
  '/',
  requirePermission('appointments.view'),
  validate({ query: listAppointmentsQuerySchema }),
  appointmentController.list,
);
// Live queue: the front desk's board for a doctor, a patient's place in it, and "Call in".
appointmentRouter.get(
  '/queue',
  requirePermission('appointments.view'),
  validate({ query: queueBoardQuerySchema }),
  appointmentController.queueBoard,
);
// Patients who missed their slot and can still come in (within the validity days): to call.
appointmentRouter.get(
  '/missed',
  requirePermission('appointments.view'),
  validate({ query: missedAppointmentsQuerySchema }),
  appointmentController.missed,
);
appointmentRouter.post(
  '/:id/follow-up',
  requirePermission('appointments.manage'),
  validate({ params: idParamsSchema }),
  appointmentController.followUp,
);
appointmentRouter.get(
  '/:id/queue',
  patientOr('appointments.view'),
  validate({ params: idParamsSchema }),
  appointmentController.queueStatus,
);
appointmentRouter.post(
  '/:id/call',
  requirePermission('appointments.manage'),
  validate({ params: idParamsSchema }),
  appointmentController.callIn,
);
appointmentRouter.get(
  '/:id',
  patientOr('appointments.view'),
  validate({ params: idParamsSchema }),
  appointmentController.getById,
);
appointmentRouter.post(
  '/:id/cancel',
  authorize('patient'),
  validate({ params: idParamsSchema, body: cancelAppointmentSchema }),
  appointmentController.cancel,
);
appointmentRouter.post(
  '/:id/reschedule',
  patientOr('appointments.manage'),
  validate({ params: idParamsSchema, body: rescheduleAppointmentSchema }),
  appointmentController.reschedule,
);
appointmentRouter.patch(
  '/:id/status',
  requirePermission('appointments.manage'),
  validate({ params: idParamsSchema, body: updateAppointmentStatusSchema }),
  appointmentController.updateStatus,
);
