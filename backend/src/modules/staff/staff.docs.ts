import { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import { UserSchema } from '../users/index.js';
import {
  createStaffSchema,
  listStaffQuerySchema,
  setStaffPasswordSchema,
  updateStaffSchema,
} from './staff.validators.js';

export function registerStaffDocs() {
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Staff'];
  const id = z.object({ id: z.string() });
  const body = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });

  registry.registerPath({
    method: 'get',
    path: '/staff',
    tags,
    summary: 'List admin-panel (staff) accounts (users.view)',
    security,
    request: { query: listStaffQuerySchema },
    responses: { 200: paginatedResponse(UserSchema), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'post',
    path: '/staff',
    tags,
    summary: 'Create a staff account with a role (users.manage)',
    description: 'Only roles whose permissions the caller holds can be assigned.',
    security,
    request: { body: body(registry.register('CreateStaffRequest', createStaffSchema)) },
    responses: {
      201: successResponse(UserSchema, 'Created'),
      403: errorResponses[403],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/staff/{id}',
    tags,
    summary: 'Get a staff account (users.view)',
    security,
    request: { params: id },
    responses: { 200: successResponse(UserSchema), 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'patch',
    path: '/staff/{id}',
    tags,
    summary: 'Change name, phone, role, front desk branch, or enable/disable (users.manage)',
    description:
      'A new role or disabling signs the account out everywhere. The last active Super Admin stays.',
    security,
    request: { params: id, body: body(registry.register('UpdateStaffRequest', updateStaffSchema)) },
    responses: {
      200: successResponse(UserSchema),
      403: errorResponses[403],
      404: errorResponses[404],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/staff/{id}/password',
    tags,
    summary: "Set a staff member's password and sign them out everywhere (users.manage)",
    security,
    request: { params: id, body: body(registry.register('SetStaffPasswordRequest', setStaffPasswordSchema)) },
    responses: { 204: { description: 'Password set' }, 403: errorResponses[403], 404: errorResponses[404] },
  });
}
