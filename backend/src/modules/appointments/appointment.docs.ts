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
  DoctorRatingsSchema,
  DoctorRatingsSummarySchema,
  doctorRatingsQuerySchema,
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
    summary: "A doctor's queue for a day: the signed-in doctor's own, or `doctorId`'s",
    description:
      "Without `doctorId`: the account's own doctor (both null for accounts not linked to a doctor). " +
      "With it: that doctor's day, for accounts with appointments.view (403 otherwise).",
    security,
    request: { query: myDayQuerySchema },
    responses: { 200: successResponse(registry.register('MyDay', MyDaySchema)), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/missed',
    tags,
    summary:
      'Patients to call: missed visits (not checked in within the grace minutes) that are still valid, not called yet (admin)',
    security,
    request: { query: missedAppointmentsQuerySchema },
    responses: { 200: successResponse(registry.register('MissedAppointments', MissedAppointmentsSchema)) },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/ratings',
    tags,
    summary: "Every rated doctor's average stars and number of ratings (admin; never published)",
    security,
    responses: {
      200: successResponse(registry.register('DoctorRatingsSummary', DoctorRatingsSummarySchema)),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/appointments/ratings/{id}',
    tags,
    summary: "A doctor's average stars and newest rated visits, with comments (admin; id is the doctor's)",
    security,
    request: { params: idParamsSchema, query: doctorRatingsQuerySchema },
    responses: { 200: successResponse(registry.register('DoctorRatings', DoctorRatingsSchema)) },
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
    summary:
      'What a booking would cost, with the follow-up price or membership benefit it gets (admins pass patientId)',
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
    description:
      "A patient's own booking with something to pay is held as pending_payment (holdExpiresAt, 15 minutes, never past the start) until it is paid online, which confirms it; unpaid, it is let go. With nothing to pay it is confirmed at once. Refused (400) when online payment is off. Bookings by the hospital are confirmed and paid at the counter.",
    security,
    request: { body: json(BookRequest) },
    responses: {
      201: successResponse(Appointment, 'Booked'),
      400: errorResponses[400],
      404: errorResponses[404],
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
      'Move a booked visit to another slot with the same doctor; fee and payment are kept (patient: own, up to 2 times; admin: any). A missed visit gets a new slot the same way, free, up to its validUntil day (not counted toward the limit).',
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
      "Check in / complete / cancel / mark missed (admin). A visit nobody checks in for within the grace minutes (Settings) is marked missed by itself; until its validUntil day, checking it in moves it into that day's queue like a walk-in. After that it expires.",
    security,
    request: { params: idParamsSchema, body: json(StatusRequest) },
    responses: { 200: successResponse(Appointment), 400: errorResponses[400], 404: errorResponses[404] },
  });
}
