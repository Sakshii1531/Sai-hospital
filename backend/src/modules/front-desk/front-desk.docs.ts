import { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import {
  DeskArrivalDetailsSchema,
  DeskArrivalSchema,
  deskInvoiceQuerySchema,
  DeskLabSchema,
  deskPartsSchema,
  deskPatientQuerySchema,
  DeskPatientSchema,
  deskPaymentSchema,
  DeskDoctorSchema,
  deskQuerySchema,
  deskQuoteQuerySchema,
  DeskQuoteSchema,
  deskTodayQuerySchema,
  DeskBranchSchema,
  DeskTodaySchema,
  DeskVisitSchema,
  walkInSchema,
} from './front-desk.validators.js';

export function registerFrontDeskDocs() {
  const tags = ['Front desk'];
  const security = [{ [bearerAuth.name]: [] }];
  registry.register('DeskVisit', DeskVisitSchema);
  registry.register('DeskLab', DeskLabSchema);
  const Arrival = registry.register('DeskArrival', DeskArrivalSchema);
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const errors = { 400: errorResponses[400], 403: errorResponses[403], 404: errorResponses[404] };

  const get = (path: string, summary: string, query: z.ZodObject, data: z.ZodType) =>
    registry.registerPath({
      method: 'get',
      path: `/front-desk${path}`,
      tags,
      summary: `${summary} (front_desk.use, own branch)`,
      security,
      request: { query },
      responses: { 200: successResponse(data), ...errors },
    });
  get(
    '/branches',
    "The branches whose desk this account may work (every active one for administrators), with today's bookings",
    z.object({}),
    z.array(registry.register('DeskBranch', DeskBranchSchema)),
  );
  get(
    '/today',
    "Today's arrivals (doctor visits, lab tests, or both in one booking), or a search by name, phone or booking ID. No clinical details",
    deskTodayQuerySchema,
    registry.register('DeskToday', DeskTodaySchema),
  );
  get(
    '/doctors',
    'Doctors seeing patients today, with their queue and free times',
    deskQuerySchema,
    z.array(registry.register('DeskDoctor', DeskDoctorSchema)),
  );
  get(
    '/patient',
    'The patient with exactly this mobile number',
    deskPatientQuerySchema,
    registry.register('DeskPatient', DeskPatientSchema),
  );
  get('/quote', 'What a walk-in would pay today', deskQuoteQuerySchema, DeskQuoteSchema);

  registry.registerPath({
    method: 'post',
    path: '/front-desk/walk-ins',
    tags,
    summary: 'Book a walk-in for today and check them in, paid or not (front_desk.use, own branch)',
    security,
    request: { query: deskQuerySchema, body: json(registry.register('WalkInRequest', walkInSchema)) },
    responses: { 201: successResponse(Arrival), 409: errorResponses[409], ...errors },
  });
  const onArrival = { params: idParamsSchema, query: deskQuerySchema };
  registry.registerPath({
    method: 'get',
    path: '/front-desk/arrivals/{id}',
    tags,
    summary:
      'One booking (by its id, or its visit or lab order): patient, parts and payment. No clinical details (front_desk.use, own branch)',
    security,
    request: onArrival,
    responses: {
      200: successResponse(registry.register('DeskArrivalDetails', DeskArrivalDetailsSchema)),
      ...errors,
    },
  });
  const Parts = registry.register('DeskPartsRequest', deskPartsSchema);
  for (const [action, summary, body] of [
    [
      'check-in',
      "Check a patient in, once for the whole booking: into their doctor's live queue and the lab's sample queue. `parts`: only those",
      Parts,
    ],
    ['undo-check-in', 'Undo a check-in, until the patient is called in or the sample is taken', Parts],
    [
      'payment',
      'Take what is due at the counter, for both parts or one',
      registry.register('DeskPaymentRequest', deskPaymentSchema),
    ],
    ['refund', 'Cash handed back for what was cancelled after it was paid at the hospital', undefined],
  ] as const)
    registry.registerPath({
      method: 'post',
      path: `/front-desk/arrivals/{id}/${action}`,
      tags,
      summary: `${summary} (front_desk.use, own branch)`,
      security,
      request: { ...onArrival, ...(body && { body: json(body) }) },
      responses: { 200: successResponse(Arrival), 409: errorResponses[409], ...errors },
    });
  registry.registerPath({
    method: 'get',
    path: '/front-desk/arrivals/{id}/invoice.pdf',
    tags,
    summary: 'The PDF invoice of what is paid, without test names (front_desk.use, own branch)',
    security,
    request: { params: idParamsSchema, query: deskInvoiceQuerySchema },
    responses: { 200: { description: 'PDF file' }, ...errors },
  });
}
