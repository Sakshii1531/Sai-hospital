export { appointmentRouter } from './appointment.routes.js';
export {
  appointmentService,
  MAX_PATIENT_RESCHEDULES,
  onVideoPaid,
  onVisitCompleted,
  onVideoPaymentFailed,
  type HomeSlotRules,
  type VideoPaymentOutcome,
} from './appointment.service.js';
export type { Appointment, AppointmentStatus } from './appointment.model.js';
export { HOLD_EXPIRED_REASON } from './appointment.model.js';
export { registerAppointmentDocs } from './appointment.docs.js';
export { appointmentQueue, processAppointmentJob, scheduleAppointmentSweep } from './appointment.jobs.js';
export { AppointmentSchema, bookingFormFields, type AppointmentDto } from './appointment.validators.js';
export { APPOINTMENT_SCOPES, MAX_NOTICE_MINUTES } from './appointment.validators.js';
