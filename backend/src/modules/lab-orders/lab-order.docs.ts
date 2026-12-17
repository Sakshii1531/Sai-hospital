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
  cancelLabOrderSchema,
  createLabOrderSchema,
  LabOrderSchema,
  listLabOrdersQuerySchema,
  myLabOrdersQuerySchema,
  ReportLinkSchema,
  reportParamsSchema,
  testParamsSchema,
  updateLabOrderStatusSchema,
} from './lab-order.validators.js';

export function registerLabOrderDocs() {
  const LabOrder = registry.register('LabOrder', LabOrderSchema);
  const ReportLink = registry.register('ReportLink', ReportLinkSchema);
  const CreateRequest = registry.register('CreateLabOrderRequest', createLabOrderSchema);
  const StatusRequest = registry.register('UpdateLabOrderStatusRequest', updateLabOrderStatusSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const tags = ['Lab orders'];
  const base = '/diagnostics/orders';

  registry.registerPath({
    method: 'post',
    path: base,
    tags,
    summary: 'Order diagnostic tests at a branch (patients for themselves; admins pass patientId)',
    description:
      "A patient's own booking with something to pay is held as pending_payment (holdExpiresAt, 15 minutes, never past the start) until it is paid online, which confirms it; unpaid, it is let go. With nothing to pay it is confirmed at once. Refused (400) when online payment is off. Bookings by the hospital are confirmed and paid at the counter.",
    security,
    request: { body: json(CreateRequest) },
    responses: { 201: successResponse(LabOrder), 400: errorResponses[400], 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'get',
    path: `${base}/mine`,
    tags,
    summary: "The signed-in patient's lab orders",
    security,
    request: { query: myLabOrdersQuerySchema },
    responses: { 200: paginatedResponse(LabOrder) },
  });
  registry.registerPath({
    method: 'get',
    path: base,
    tags,
    summary: 'All lab orders with filters (admin)',
    security,
    request: { query: listLabOrdersQuerySchema },
    responses: { 200: paginatedResponse(LabOrder), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'get',
    path: `${base}/{id}`,
    tags,
    summary: 'One lab order (own, or any for admin)',
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(LabOrder), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: `${base}/{id}/cancel`,
    tags,
    summary:
      'Cancel own order before sample collection; a paid one only when booked with a doctor visit (patient)',
    security,
    request: { params: idParamsSchema, body: json(cancelLabOrderSchema) },
    responses: {
      200: successResponse(LabOrder),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
    },
  });
  registry.registerPath({
    method: 'post',
    path: `${base}/{id}/tests/{testId}/cancel`,
    tags,
    summary:
      'Cancel one test of an own order before sample collection; what was paid for it is refunded (patient)',
    security,
    request: { params: testParamsSchema, body: json(cancelLabOrderSchema) },
    responses: { 200: successResponse(LabOrder), 400: errorResponses[400], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'patch',
    path: `${base}/{id}/status`,
    tags,
    summary: 'Sample collected / processing / report ready / cancel (admin)',
    security,
    request: { params: idParamsSchema, body: json(StatusRequest) },
    responses: {
      200: successResponse(LabOrder),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
    },
  });
  registry.registerPath({
    method: 'post',
    path: `${base}/{id}/reports`,
    tags,
    summary: 'Upload a report file (PDF, JPG or PNG; admin). Marks the order report-ready.',
    security,
    request: {
      params: idParamsSchema,
      body: {
        content: {
          'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }) }) },
        },
      },
    },
    responses: { 201: successResponse(LabOrder), 400: errorResponses[400] },
  });
  registry.registerPath({
    method: 'delete',
    path: `${base}/{id}/reports/{reportId}`,
    tags,
    summary: 'Remove a wrongly uploaded report (admin)',
    security,
    request: { params: reportParamsSchema },
    responses: { 200: successResponse(LabOrder), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: `${base}/{id}/reports/{reportId}/link`,
    tags,
    summary: 'A download link valid for 5 minutes (patients: paid orders only)',
    security,
    request: { params: reportParamsSchema },
    responses: { 200: successResponse(ReportLink), 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: `${base}/{id}/reports/{reportId}/file`,
    tags,
    summary: 'The report file itself (PDF or image), to show in the page (patients: paid orders only)',
    security,
    request: { params: reportParamsSchema },
    responses: {
      200: {
        description: 'The file',
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
}
