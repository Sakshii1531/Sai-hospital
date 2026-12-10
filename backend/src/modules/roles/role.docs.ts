import { z } from 'zod';

import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import {
  AccessSchema,
  createRoleSchema,
  PermissionCatalogueSchema,
  PermissionSchema,
  RoleSchema,
  updateRoleSchema,
} from './role.validators.js';

export function registerRoleDocs() {
  registry.register('Permission', PermissionSchema);
  registry.register('Access', AccessSchema);
  const Role = registry.register('Role', RoleSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Roles'];
  const id = z.object({ id: z.string() });
  const body = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });

  registry.registerPath({
    method: 'get',
    path: '/roles/permissions',
    tags,
    summary: 'Every permission a role can have, grouped by module (users.view)',
    security,
    responses: {
      200: successResponse(registry.register('PermissionCatalogue', PermissionCatalogueSchema)),
      403: errorResponses[403],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/roles',
    tags,
    summary: 'List roles, Super Admin first (users.view)',
    security,
    responses: { 200: successResponse(z.array(Role)), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'get',
    path: '/roles/{id}',
    tags,
    summary: 'Get a role (users.view)',
    security,
    request: { params: id },
    responses: { 200: successResponse(Role), 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/roles',
    tags,
    summary: 'Create a role (roles.manage)',
    description: 'Only permissions the caller holds can be granted. "manage" adds the module\'s "view".',
    security,
    request: { body: body(registry.register('CreateRoleRequest', createRoleSchema)) },
    responses: {
      201: successResponse(Role, 'Created'),
      403: errorResponses[403],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/roles/{id}',
    tags,
    summary: 'Rename a role or change its permissions (roles.manage). Not the Super Admin role.',
    security,
    request: { params: id, body: body(registry.register('UpdateRoleRequest', updateRoleSchema)) },
    responses: {
      200: successResponse(Role),
      403: errorResponses[403],
      404: errorResponses[404],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/roles/{id}',
    tags,
    summary: 'Delete a role no staff account has (roles.manage)',
    security,
    request: { params: id },
    responses: {
      204: { description: 'Deleted' },
      403: errorResponses[403],
      404: errorResponses[404],
      409: errorResponses[409],
    },
  });
}
