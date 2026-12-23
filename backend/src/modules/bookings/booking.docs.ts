import { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  BookingSchema,
  createBookingSchema,
  DoctorLabSchema,
  doctorLabsQuerySchema,
  labQueueQuerySchema,
  LabQueueSchema,
  SampleCardSchema,
  myBookingsQuerySchema,
} from './booking.validators.js';

export function registerBookingDocs() {
  const tags = ['Combined bookings'];
  const security = [{ [bearerAuth.name]: [] }];
  const Booking = registry.register('CombinedBooking', BookingSchema);

  registry.registerPath({
    method: 'post',
    path: '/bookings',
    tags,
    summary: 'Book a doctor visit and lab tests together, at one branch, for one person (patient)',
    description:
      'Each part is either booked now or one the patient already has and has not started. All or nothing: if one part cannot be booked, the other is left as it was. Parts booked now wait for their online payment (pending_payment, held for 15 minutes); one combined bill pays both and confirms them.',
    security,
    request: {
      body: {
        content: {
          'application/json': {
            schema: registry.register('CreateCombinedBookingRequest', createBookingSchema),
          },
        },
      },
    },
    responses: {
      201: successResponse(Booking),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/bookings/mine',
    tags,
    summary: "The patient's combined bookings; half-done ones stay open until both parts are finished",
    security,
    request: { query: myBookingsQuerySchema },
    responses: { 200: paginatedResponse(Booking) },
  });
  registry.registerPath({
    method: 'get',
    path: '/bookings/{id}',
    tags,
    summary: 'One combined booking: live status of each part, what can be cancelled, and the money (patient)',
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Booking), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/bookings/lab-queue',
    tags,
    summary: 'Sample collection queue of a day: waiting, expected and done (lab_orders.view)',
    security,
    request: { query: labQueueQuerySchema },
    responses: {
      200: successResponse(registry.register('LabQueue', LabQueueSchema)),
      403: errorResponses[403],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/bookings/lab-queue/{id}',
    tags,
    summary:
      'One lab order at the sample counter: identity, tests, fasting and preparation, branch and payment (lab_orders.view)',
    description:
      'Only what the sample collection needs: no doctor notes, prices or other billing. Orders still waiting for their online payment are not found.',
    security,
    request: { params: idParamsSchema },
    responses: {
      200: successResponse(registry.register('SampleCard', SampleCardSchema)),
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/bookings/my-day',
    tags,
    summary: "How far the lab tests booked with a doctor's visits of a day are (own, or `doctorId`'s)",
    security,
    request: { query: doctorLabsQuerySchema },
    responses: {
      200: successResponse(z.array(registry.register('DoctorLab', DoctorLabSchema))),
      403: errorResponses[403],
    },
  });
}
