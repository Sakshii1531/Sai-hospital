import type { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import {
  createFamilyMemberSchema,
  FamilyMemberSchema,
  updateFamilyMemberSchema,
} from './family.validators.js';

export function registerFamilyDocs() {
  const Member = registry.register('FamilyMember', FamilyMemberSchema);
  const CreateRequest = registry.register('CreateFamilyMemberRequest', createFamilyMemberSchema);
  const UpdateRequest = registry.register('UpdateFamilyMemberRequest', updateFamilyMemberSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const tags = ['Family'];

  registry.registerPath({
    method: 'get',
    path: '/family',
    tags,
    summary: "The patient's family members (people they book visits and tests for)",
    security,
    responses: { 200: successResponse(Member.array()) },
  });
  registry.registerPath({
    method: 'post',
    path: '/family',
    tags,
    summary: 'Add a family member (patient; up to 10)',
    security,
    request: { body: json(CreateRequest) },
    responses: { 201: successResponse(Member), 400: errorResponses[400], 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'patch',
    path: '/family/{id}',
    tags,
    summary: 'Edit a family member; "" clears an optional field (patient)',
    security,
    request: { params: idParamsSchema, body: json(UpdateRequest) },
    responses: { 200: successResponse(Member), 404: errorResponses[404], 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'delete',
    path: '/family/{id}',
    tags,
    summary: 'Remove a family member; past visits keep their name (patient)',
    security,
    request: { params: idParamsSchema },
    responses: { 204: { description: 'Removed' }, 404: errorResponses[404] },
  });
}
