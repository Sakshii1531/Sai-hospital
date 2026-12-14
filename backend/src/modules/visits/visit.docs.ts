import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { ReportLinkSchema } from '../lab-orders/index.js';
import {
  finishVisitSchema,
  historyReportParamsSchema,
  myPrescriptionsQuerySchema,
  PrescriptionListItemSchema,
  updateVisitSchema,
  visitFeedbackSchema,
  VisitHistorySchema,
  VisitSchema,
} from './visit.validators.js';

export function registerVisitDocs() {
  const Visit = registry.register('Visit', VisitSchema);
  const tags = ['Visits'];
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: Parameters<typeof registry.register>[1]) => ({
    content: { 'application/json': { schema } },
  });
  const responses = {
    200: successResponse(Visit),
    400: errorResponses[400],
    403: errorResponses[403],
    404: errorResponses[404],
  };

  registry.registerPath({
    method: 'get',
    path: '/visits/prescriptions/mine',
    tags,
    summary: "The patient's prescriptions from hospital visits and video consultations, newest first",
    security,
    request: { query: myPrescriptionsQuerySchema },
    responses: {
      200: paginatedResponse(registry.register('PrescriptionListItem', PrescriptionListItemSchema)),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/visits/{id}',
    tags,
    summary:
      'A hospital visit by appointment id, with its prescription (patient: own; its doctor; staff). Private notes: its doctor only',
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Visit), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/visits/{id}/history',
    tags,
    summary:
      "The patient's medical history: earlier visits, prescriptions and lab reports (the visit's doctor only)",
    security,
    request: { params: idParamsSchema },
    responses: {
      200: successResponse(registry.register('VisitHistory', VisitHistorySchema)),
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/visits/{id}/history/reports/{orderId}/{reportId}/link',
    tags,
    summary: "A short-lived link to a lab report of that history (the visit's doctor only)",
    security,
    request: { params: historyReportParamsSchema },
    responses: {
      200: successResponse(ReportLinkSchema),
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/visits/{id}/finish',
    tags,
    summary:
      'Complete the visit, with an optional prescription and private notes; the patient is told (its doctor)',
    security,
    request: {
      params: idParamsSchema,
      body: json(registry.register('FinishVisitRequest', finishVisitSchema)),
    },
    responses,
  });
  registry.registerPath({
    method: 'patch',
    path: '/visits/{id}',
    tags,
    summary:
      'Write or amend the prescription and private notes, during the visit or up to 24 hours after (its doctor)',
    security,
    request: {
      params: idParamsSchema,
      body: json(registry.register('UpdateVisitRequest', updateVisitSchema)),
    },
    responses,
  });
  registry.registerPath({
    method: 'get',
    path: '/visits/{id}/prescription.pdf',
    tags,
    summary: 'The prescription as a PDF',
    security,
    request: { params: idParamsSchema },
    responses: {
      200: {
        description: 'The prescription as a PDF file',
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/visits/{id}/feedback',
    tags,
    summary: 'Rate a completed visit, once, within 30 days (patient)',
    security,
    request: {
      params: idParamsSchema,
      body: json(registry.register('VisitFeedbackRequest', visitFeedbackSchema)),
    },
    responses: { ...responses, 409: errorResponses[409] },
  });
}
