import { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import {
  deskPatientQuerySchema,
  DeskPatientSchema,
  deskPaymentSchema,
  DeskDoctorSchema,
  deskQuerySchema,
  deskQuoteQuerySchema,
  DeskQuoteSchema,
  deskTodayQuerySchema,
  DeskTodaySchema,
  DeskVisitSchema,
  walkInSchema,
} from './front-desk.validators.js';

export function registerFrontDeskDocs() {
  const tags = ['Front desk'];
  const security = [{ [bearerAuth.name]: [] }];
  const Visit = registry.register('DeskVisit', DeskVisitSchema);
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
    '/today',
    "Today's hospital visits, or a search by name, phone or booking ID. No clinical details",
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
    responses: { 201: successResponse(Visit), 409: errorResponses[409], ...errors },
  });
  for (const [action, summary] of [
    ['check-in', "Check a patient in: they join their doctor's live queue"],
    ['undo-check-in', 'Undo a check-in, until the patient is called in'],
  ] as const)
    registry.registerPath({
      method: 'post',
      path: `/front-desk/visits/{id}/${action}`,
      tags,
      summary: `${summary} (front_desk.use, own branch)`,
      security,
      request: { params: idParamsSchema, query: deskQuerySchema },
      responses: { 200: successResponse(Visit), ...errors },
    });
  registry.registerPath({
    method: 'post',
    path: '/front-desk/visits/{id}/payment',
    tags,
    summary: 'Record the fee as paid at the counter (front_desk.use, own branch)',
    security,
    request: {
      params: idParamsSchema,
      query: deskQuerySchema,
      body: json(registry.register('DeskPaymentRequest', deskPaymentSchema)),
    },
    responses: { 200: successResponse(Visit), 409: errorResponses[409], ...errors },
  });
  registry.registerPath({
    method: 'get',
    path: '/front-desk/visits/{id}/invoice.pdf',
    tags,
    summary: 'The PDF invoice of a paid visit (front_desk.use, own branch)',
    security,
    request: { params: idParamsSchema, query: deskQuerySchema },
    responses: { 200: { description: 'PDF file' }, ...errors },
  });
}
