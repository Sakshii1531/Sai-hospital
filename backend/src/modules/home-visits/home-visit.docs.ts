import type { ZodType } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  bookHomeVisitSchema,
  cancelHomeVisitSchema,
  confirmHomeVisitSchema,
  homeAvailabilityQuerySchema,
  HomeAvailabilitySchema,
  homeQuoteQuerySchema,
  HomeQuoteSchema,
  HomeVisitConfigSchema,
  HomeVisitSchema,
  HomeVisitServiceabilitySchema,
  HomeVisitSettingsSchema,
  linkCollectionSchema,
  listHomeVisitsQuerySchema,
  missedSchema,
  myHomeVisitsQuerySchema,
  reachedSchema,
  rescheduleHomeVisitSchema,
  serviceabilityQuerySchema,
  updateHomeVisitSettingsSchema,
} from './home-visit.validators.js';

export function registerHomeVisitDocs() {
  const HomeVisit = registry.register('HomeVisit', HomeVisitSchema);
  const Settings = registry.register('HomeVisitSettings', HomeVisitSettingsSchema);
  const tags = ['Home visits'];
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: ZodType, name: string) => ({
    content: { 'application/json': { schema: registry.register(name, schema) } },
  });
  const visit = {
    200: successResponse(HomeVisit),
    400: errorResponses[400],
    403: errorResponses[403],
    404: errorResponses[404],
    409: errorResponses[409],
  };
  const action = (path: string, summary: string, body?: [ZodType, string]) =>
    registry.registerPath({
      method: 'post',
      path: `/home-visits/{id}/${path}`,
      tags,
      summary,
      security,
      request: { params: idParamsSchema, ...(body && { body: json(...body) }) },
      responses: visit,
    });

  registry.registerPath({
    method: 'get',
    path: '/home-visits/config',
    tags,
    summary: 'Home-visit rules and fees patients see before booking',
    security,
    responses: { 200: successResponse(registry.register('HomeVisitConfig', HomeVisitConfigSchema)) },
  });
  registry.registerPath({
    method: 'get',
    path: '/home-visits/settings',
    tags,
    summary: 'Home-visit settings: areas (PIN code → branch, fee), radius per branch, fees and rules',
    security,
    responses: { 200: successResponse(Settings), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'patch',
    path: '/home-visits/settings',
    tags,
    summary: 'Change the home-visit settings (lists are replaced whole)',
    security,
    request: { body: json(updateHomeVisitSettingsSchema, 'UpdateHomeVisitSettingsRequest') },
    responses: { 200: successResponse(Settings), 400: errorResponses[400], 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'get',
    path: '/home-visits/serviceability',
    tags,
    summary: 'Whether doctors visit this address, from which branch, or what to book instead',
    security,
    request: { query: serviceabilityQuerySchema },
    responses: {
      200: successResponse(registry.register('HomeVisitServiceability', HomeVisitServiceabilitySchema)),
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/home-visits/availability',
    tags,
    summary: "A doctor's home-visit times on a date (own hours, travel buffers and notice applied)",
    security,
    request: { query: homeAvailabilityQuerySchema },
    responses: {
      200: successResponse(registry.register('HomeAvailability', HomeAvailabilitySchema)),
      400: errorResponses[400],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/home-visits/quote',
    tags,
    summary: 'The price of a home visit: consultation and home-visit fee, with the cancellation fees',
    security,
    request: { query: homeQuoteQuerySchema },
    responses: {
      200: successResponse(registry.register('HomeQuote', HomeQuoteSchema)),
      400: errorResponses[400],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/home-visits',
    tags,
    summary: 'Book a home visit (held until paid online; purpose home_visit)',
    security,
    request: { body: json(bookHomeVisitSchema, 'BookHomeVisitRequest') },
    responses: { ...visit, 201: successResponse(HomeVisit) },
  });
  registry.registerPath({
    method: 'get',
    path: '/home-visits/mine',
    tags,
    summary: "The patient's home visits",
    security,
    request: { query: myHomeVisitsQuerySchema },
    responses: { 200: paginatedResponse(HomeVisit) },
  });
  registry.registerPath({
    method: 'get',
    path: '/home-visits',
    tags,
    summary: 'The Home visits queue (staff: all; a doctor: their own)',
    security,
    request: { query: listHomeVisitsQuerySchema },
    responses: { 200: paginatedResponse(HomeVisit), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'get',
    path: '/home-visits/{id}',
    tags,
    summary: 'A home visit (patient: own, with its code and terms; its doctor; staff)',
    security,
    request: { params: idParamsSchema },
    responses: visit,
  });
  action('cancel', 'Cancel (patient: one fee at most, shown first; staff: full refund)', [
    cancelHomeVisitSchema,
    'CancelHomeVisitRequest',
  ]);
  action('reschedule', 'Move to another home-visit time (free after a miss)', [
    rescheduleHomeVisitSchema,
    'RescheduleHomeVisitRequest',
  ]);
  action('confirm', 'Staff: confirm the visit and the route', [
    confirmHomeVisitSchema,
    'ConfirmHomeVisitRequest',
  ]);
  action('on-the-way', 'The doctor left for the home');
  action('reached', "The doctor is at the door and checked the patient's 4-digit code", [
    reachedSchema,
    'HomeVisitReachedRequest',
  ]);
  action('complete', 'Mark done (the prescription is written on the visit, as for a clinic visit)');
  action('missed', "Did not happen: on the patient's side (not home) or the hospital's", [
    missedSchema,
    'HomeVisitMissedRequest',
  ]);
  registry.registerPath({
    method: 'put',
    path: '/home-visits/{id}/home-collection',
    tags,
    summary: 'Keep a home sample collection alongside this visit (each keeps its own status)',
    security,
    request: { params: idParamsSchema, body: json(linkCollectionSchema, 'LinkHomeCollectionRequest') },
    responses: visit,
  });
  registry.registerPath({
    method: 'delete',
    path: '/home-visits/{id}/home-collection',
    tags,
    summary: 'Stop keeping the home sample collection alongside this visit',
    security,
    request: { params: idParamsSchema },
    responses: visit,
  });
}
