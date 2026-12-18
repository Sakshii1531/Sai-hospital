import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  LeadSavedSchema,
  LeadSchema,
  listLeadsQuerySchema,
  saveLeadSchema,
  updateLeadSchema,
} from './lead.validators.js';

export function registerLeadDocs() {
  const Lead = registry.register('Lead', LeadSchema);
  const tags = ['Leads'];
  const security = [{ [bearerAuth.name]: [] }];

  registry.registerPath({
    method: 'put',
    path: '/leads/session',
    tags,
    summary: 'Save an unfinished booking (public; the booking form calls it as the visitor goes)',
    description:
      'Send everything chosen so far. One open lead is kept per phone number; it is marked converted when the booking made from it is confirmed.',
    request: {
      body: {
        content: { 'application/json': { schema: registry.register('SaveLeadRequest', saveLeadSchema) } },
      },
    },
    responses: {
      200: successResponse(registry.register('LeadSaved', LeadSavedSchema)),
      422: errorResponses[422],
      429: errorResponses[429],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/leads',
    tags,
    summary: 'Unfinished and converted bookings, latest activity first (admin)',
    security,
    request: { query: listLeadsQuerySchema },
    responses: { 200: paginatedResponse(Lead), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'patch',
    path: '/leads/{id}',
    tags,
    summary: 'Mark a lead contacted or closed, or note something (admin)',
    security,
    request: {
      params: idParamsSchema,
      body: {
        content: { 'application/json': { schema: registry.register('UpdateLeadRequest', updateLeadSchema) } },
      },
    },
    responses: { 200: successResponse(Lead), 404: errorResponses[404], 409: errorResponses[409] },
  });
}
