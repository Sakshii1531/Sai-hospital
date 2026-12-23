import { z } from 'zod';

import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import { SiteSettingsSchema, updateSettingsSchema } from './settings.validators.js';

export function registerSettingsDocs() {
  const Settings = registry.register('SiteSettings', SiteSettingsSchema);
  registry.registerPath({
    method: 'get',
    path: '/settings',
    tags: ['Settings'],
    summary: 'Public hospital name, home banner text, contacts and chat availability',
    responses: { 200: successResponse(Settings) },
  });
  registry.registerPath({
    method: 'patch',
    path: '/settings',
    tags: ['Settings'],
    summary:
      'Update the hospital name, banner text, contacts and chat availability (admin). Send "" to clear a field.',
    security: [{ [bearerAuth.name]: [] }],
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('UpdateSettingsRequest', updateSettingsSchema) },
        },
      },
    },
    responses: {
      200: successResponse(Settings),
      401: errorResponses[401],
      403: errorResponses[403],
      422: errorResponses[422],
    },
  });
  for (const [slug, label, maxMb] of [
    ['logo', "the hospital's logo", 2],
    ['hero-image', 'the home banner picture', 5],
    ['faq-image', 'the picture beside the FAQ section', 5],
  ] as const) {
    registry.registerPath({
      method: 'put',
      path: `/settings/${slug}`,
      tags: ['Settings'],
      summary: `Upload or replace ${label}: JPG, PNG or WebP, up to ${maxMb} MB (admin)`,
      security: [{ [bearerAuth.name]: [] }],
      request: {
        body: {
          content: {
            'multipart/form-data': { schema: z.object({ image: z.string().openapi({ format: 'binary' }) }) },
          },
        },
      },
      responses: {
        200: successResponse(Settings),
        400: errorResponses[400],
        401: errorResponses[401],
        403: errorResponses[403],
      },
    });
    registry.registerPath({
      method: 'delete',
      path: `/settings/${slug}`,
      tags: ['Settings'],
      summary: `Remove ${label} (admin)`,
      security: [{ [bearerAuth.name]: [] }],
      responses: { 200: successResponse(Settings), 401: errorResponses[401], 403: errorResponses[403] },
    });
  }
}
