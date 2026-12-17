import { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  AnnouncementSchema,
  createAnnouncementSchema,
  listAnnouncementsQuerySchema,
  reorderAnnouncementsSchema,
  updateAnnouncementSchema,
} from './announcement.validators.js';

export function registerAnnouncementDocs() {
  const Announcement = registry.register('Announcement', AnnouncementSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Announcements & offers'];
  const id = z.object({ id: z.string() });
  const image = z.string().openapi({ format: 'binary' });
  const json = (name: string, schema: z.ZodType) => ({
    content: { 'application/json': { schema: registry.register(name, schema) } },
  });

  registry.registerPath({
    method: 'get',
    path: '/announcements',
    tags,
    summary: 'List announcements and offers',
    description:
      'Visitors get what is live now (active, within its dates) for every branch and the `branchId` given, in display order. Staff with content.manage can ask for `scope=all`.',
    request: { query: listAnnouncementsQuerySchema },
    responses: { 200: paginatedResponse(Announcement), 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'get',
    path: '/announcements/{id}',
    tags,
    summary: 'Get one (visitors: only while live)',
    request: { params: id },
    responses: { 200: successResponse(Announcement), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/announcements',
    tags,
    summary: 'Add an announcement or offer (admin); add a picture with PUT /{id}/image',
    security,
    request: { body: json('CreateAnnouncementRequest', createAnnouncementSchema) },
    responses: {
      201: successResponse(Announcement),
      403: errorResponses[403],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/announcements/{id}',
    tags,
    summary: 'Edit, or show/hide it; "" clears an optional field (admin)',
    security,
    request: { params: id, body: json('UpdateAnnouncementRequest', updateAnnouncementSchema) },
    responses: {
      200: successResponse(Announcement),
      400: errorResponses[400],
      403: errorResponses[403],
      404: errorResponses[404],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/announcements/{id}/image',
    tags,
    summary: 'Add or replace its picture: JPG, PNG or WebP, up to 5 MB (admin)',
    security,
    request: { params: id, body: { content: { 'multipart/form-data': { schema: z.object({ image }) } } } },
    responses: {
      200: successResponse(Announcement),
      400: errorResponses[400],
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/announcements/{id}/image',
    tags,
    summary: 'Remove its picture (admin)',
    security,
    request: { params: id },
    responses: { 200: successResponse(Announcement), 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'delete',
    path: '/announcements/{id}',
    tags,
    summary: 'Delete, with its picture (admin)',
    security,
    request: { params: id },
    responses: { 204: { description: 'Deleted' }, 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'put',
    path: '/announcements/order',
    tags,
    summary: 'Set the display order of one kind: every id of that kind, first to last (admin)',
    security,
    request: { body: json('ReorderAnnouncementsRequest', reorderAnnouncementsSchema) },
    responses: {
      200: successResponse(z.array(Announcement)),
      403: errorResponses[403],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
}
