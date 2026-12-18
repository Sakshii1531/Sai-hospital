import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  authenticate,
  authorize,
  patientOr,
  patientOrAny,
  requireAnyPermission,
  requirePermission,
} from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { appointmentController } from './appointment.controller.js';
import {
  availabilityQuerySchema,
  bookAppointmentSchema,
  cancelAppointmentSchema,
  doctorRatingsQuerySchema,
  listAppointmentsQuerySchema,
  missedAppointmentsQuerySchema,
  myAppointmentsQuerySchema,
  myDayQuerySchema,
  queueBoardQuerySchema,
  quoteQuerySchema,
  rescheduleAppointmentSchema,
  updateAppointmentStatusSchema,
} from './appointment.validators.js';

export const appointmentRouter = Router();

// Public: visitors pick a time before they sign in. Free and taken times only, nobody's name.
appointmentRouter.get(
  '/availability',
  validate({ query: availabilityQuerySchema }),
  appointmentController.availability,
);

appointmentRouter.use(authenticate);

appointmentRouter.get(
  '/quote',
  patientOr('appointments.manage'),
  validate({ query: quoteQuerySchema }),
  appointmentController.quote,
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
// A doctor's own patients for a day (their own only, so either permission will do).
appointmentRouter.get(
  '/my-day',
  requireAnyPermission('appointments.view', 'teleconsult.conduct'),
  validate({ query: myDayQuerySchema }),
  appointmentController.myDay,
);
// Patients who missed their slot and can still come in (within the validity days): to call.
appointmentRouter.get(
  '/missed',
  requirePermission('appointments.view'),
  validate({ query: missedAppointmentsQuerySchema }),
  appointmentController.missed,
);
// Patients' ratings of their visits: every doctor's average, and one doctor's newest comments.
appointmentRouter.get(
  '/ratings',
  requirePermission('appointments.view'),
  appointmentController.ratingsSummary,
);
appointmentRouter.get(
  '/ratings/:id',
  requirePermission('appointments.view'),
  validate({ params: idParamsSchema, query: doctorRatingsQuerySchema }),
  appointmentController.ratingsOf,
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
// Running a visit: the front office for any doctor, a doctor for their own patients (the service checks whose).
const runVisit = requireAnyPermission('appointments.manage', 'teleconsult.conduct');
appointmentRouter.post(
  '/:id/reopen',
  runVisit,
  validate({ params: idParamsSchema }),
  appointmentController.reopen,
);
appointmentRouter.post(
  '/:id/call',
  runVisit,
  validate({ params: idParamsSchema }),
  appointmentController.callIn,
);
appointmentRouter.get(
  '/:id',
  patientOrAny('appointments.view', 'teleconsult.conduct'),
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
  runVisit,
  validate({ params: idParamsSchema, body: updateAppointmentStatusSchema }),
  appointmentController.updateStatus,
);
