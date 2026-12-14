import type { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  AppointmentSchema,
  AvailabilitySchema,
  availabilityQuerySchema,
  bookAppointmentSchema,
  cancelAppointmentSchema,
  listAppointmentsQuerySchema,
  MissedAppointmentsSchema,
  missedAppointmentsQuerySchema,
  MyDaySchema,
  myDayQuerySchema,
  myAppointmentsQuerySchema,
  QueueBoardSchema,
  queueBoardQuerySchema,
  QuoteSchema,
  quoteQuerySchema,
  QueueStatusSchema,
  rescheduleAppointmentSchema,
  updateAppointmentStatusSchema,
} from './appointment.validators.js';

export function registerAppointmentDocs() {
  const Appointment = registry.register('Appointment', AppointmentSchema);
  const Availability = registry.register('Availability', AvailabilitySchema);
  const BookRequest = registry.register('BookAppointmentRequest', bookAppointmentSchema);
  const RescheduleRequest = registry.register('RescheduleAppointmentRequest', rescheduleAppointmentSchema);
  const StatusRequest = registry.register('UpdateAppointmentStatusRequest', updateAppointmentStatusSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const tags = ['Appointments'];
  const QueueStatus = registry.register('QueueStatus', QueueStatusSchema);
  const QueueBoard = registry.register('QueueBoard', QueueBoardSchema);

  registry.registerPath({
    method: 'get',
    path: '/appointments/queue',
    tags,
    summary: "A doctor's live queue for a day, default today (admin / front desk)",
    security,
    request: { query: queueBoardQuerySchema },
    responses: { 200: successResponse(QueueBoard), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/my-day',
    tags,
    summary: "The signed-in doctor's own queue for a day (null for accounts not linked to a doctor)",
    security,
    request: { query: myDayQuerySchema },
    responses: { 200: successResponse(registry.register('MyDay', MyDaySchema)) },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/missed',
    tags,
    summary:
      'Patients to call: booked visits whose slot is over and that can still be checked in within the validity days (admin)',
    security,
    request: { query: missedAppointmentsQuerySchema },
    responses: { 200: successResponse(registry.register('MissedAppointments', MissedAppointmentsSchema)) },
  });
  registry.registerPath({
    method: 'post',
    path: '/appointments/{id}/follow-up',
    tags,
    summary: 'Record that the patient was called about a missed visit; takes it off the call list (admin)',
    security,
    request: { params: idParamsSchema },
    responses: {
      200: successResponse(Appointment),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/{id}/queue',
    tags,
    summary: "Where a visit stands in the doctor's queue now (patient: own; admin: any)",
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(QueueStatus), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/appointments/{id}/reopen',
    tags,
    summary: 'Undo marking a hospital visit done, within 10 minutes (admin; its doctor)',
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Appointment), 400: errorResponses[400] },
  });
  registry.registerPath({
    method: 'post',
    path: '/appointments/{id}/call',
    tags,
    summary: 'Call a patient in to the doctor, checking them in if needed; today only (admin; its doctor)',
    security,
    request: { params: idParamsSchema },
    responses: {
      200: successResponse(Appointment),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/appointments/availability',
    tags,
    summary: "A doctor's bookable slots on a date (hospital time)",
    security,
    request: { query: availabilityQuerySchema },
    responses: { 200: successResponse(Availability), 400: errorResponses[400], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/quote',
    tags,
    summary: 'What a booking would cost, with the follow-up price or membership benefit it gets (admins pass patientId)',
    security,
    request: { query: quoteQuerySchema },
    responses: {
      200: successResponse(registry.register('AppointmentQuote', QuoteSchema)),
      400: errorResponses[400],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/appointments',
    tags,
    summary: 'Book a slot (patients for themselves; admins pass patientId)',
    security,
    request: { body: json(BookRequest) },
    responses: {
      201: successResponse(Appointment, 'Booked'),
      400: errorResponses[400],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/mine',
    tags,
    summary: "The signed-in patient's appointments",
    security,
    request: { query: myAppointmentsQuerySchema },
    responses: { 200: paginatedResponse(Appointment) },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments',
    tags,
    summary: 'All appointments with filters (admin)',
    security,
    request: { query: listAppointmentsQuerySchema },
    responses: { 200: paginatedResponse(Appointment), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/{id}',
    tags,
    summary: 'One appointment (own, or any for admin)',
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Appointment), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/appointments/{id}/cancel',
    tags,
    summary: 'Cancel own upcoming appointment (patient)',
    security,
    request: { params: idParamsSchema, body: json(cancelAppointmentSchema) },
    responses: { 200: successResponse(Appointment), 400: errorResponses[400], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/appointments/{id}/reschedule',
    tags,
    summary:
      'Move a booked visit to another slot with the same doctor; fee and payment are kept (patient: own, up to 2 times; admin: any)',
    security,
    request: { params: idParamsSchema, body: json(RescheduleRequest) },
    responses: {
      200: successResponse(Appointment),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/appointments/{id}/status',
    tags,
    summary:
      "Check in / complete / cancel / mark no-show (admin). Checking in after the appointment day, within the validity days (Settings), moves the visit into today's queue.",
    security,
    request: { params: idParamsSchema, body: json(StatusRequest) },
    responses: { 200: successResponse(Appointment), 400: errorResponses[400], 404: errorResponses[404] },
  });
}
