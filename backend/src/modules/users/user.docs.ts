import { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import { listUsersQuerySchema, updateProfileSchema, UserSchema } from './user.validators.js';

export function registerUserDocs() {
  const User = registry.register('User', UserSchema);
  const security = [{ [bearerAuth.name]: [] }];

  registry.registerPath({
    method: 'get',
    path: '/users/me',
    tags: ['Users'],
    summary: 'Get the authenticated user',
    security,
    responses: { 200: successResponse(User), 401: errorResponses[401] },
  });

  registry.registerPath({
    method: 'patch',
    path: '/users/me',
    tags: ['Users'],
    summary: 'Update your own profile. Send "" to clear an optional field.',
    security,
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('UpdateProfileRequest', updateProfileSchema) },
        },
      },
    },
    responses: {
      200: successResponse(User),
      401: errorResponses[401],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/users/me/photo',
    tags: ['Users'],
    summary: 'Upload or replace your profile photo: JPG, PNG or WebP, up to 2 MB',
    security,
    request: {
      body: {
        content: {
          'multipart/form-data': { schema: z.object({ photo: z.string().openapi({ format: 'binary' }) }) },
        },
      },
    },
    responses: { 200: successResponse(User), 400: errorResponses[400], 401: errorResponses[401] },
  });

  registry.registerPath({
    method: 'delete',
    path: '/users/me/photo',
    tags: ['Users'],
    summary: 'Remove your profile photo',
    security,
    responses: { 200: successResponse(User), 401: errorResponses[401] },
  });

  registry.registerPath({
    method: 'get',
    path: '/users',
    tags: ['Users'],
    summary: 'List users (admin)',
    security,
    request: { query: listUsersQuerySchema },
    responses: {
      200: paginatedResponse(User),
      401: errorResponses[401],
      403: errorResponses[403],
      422: errorResponses[422],
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/users/{id}',
    tags: ['Users'],
    summary: 'Get a user by id (admin)',
    security,
    request: { params: idParamsSchema },
    responses: {
      200: successResponse(User),
      401: errorResponses[401],
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
}
