import type { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registerCrudDocs,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  listMembershipsQuerySchema,
  MembershipSchema,
  purchaseMembershipSchema,
  sellMembershipSchema,
} from './membership.validators.js';
import {
  createMembershipPlanSchema,
  listMembershipPlansQuerySchema,
  MembershipPlanSchema,
  updateMembershipPlanSchema,
} from './membership-plan.validators.js';

export function registerMembershipsDocs() {
  registerCrudDocs({
    tag: 'Memberships',
    path: '/memberships/plans',
    entity: registry.register('MembershipPlan', MembershipPlanSchema),
    create: registry.register('CreateMembershipPlanRequest', createMembershipPlanSchema),
    update: registry.register('UpdateMembershipPlanRequest', updateMembershipPlanSchema),
    listQuery: listMembershipPlansQuerySchema,
  });

  const Membership = registry.register('Membership', MembershipSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const tags = ['Memberships'];

  registry.registerPath({
    method: 'post',
    path: '/memberships/purchase',
    tags,
    summary: 'Choose a plan (patient); then pay it via /payments/checkout with purpose "membership"',
    security,
    request: { body: json(registry.register('PurchaseMembershipRequest', purchaseMembershipSchema)) },
    responses: { 201: successResponse(Membership), 404: errorResponses[404], 409: errorResponses[409] },
  });
  registry.registerPath({
    method: 'get',
    path: '/memberships/mine',
    tags,
    summary: "The signed-in patient's memberships, newest first",
    security,
    responses: { 200: successResponse(Membership.array()) },
  });
  registry.registerPath({
    method: 'get',
    path: '/memberships',
    tags,
    summary: "Patients' memberships (admin)",
    security,
    request: { query: listMembershipsQuerySchema },
    responses: { 200: paginatedResponse(Membership), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'post',
    path: '/memberships',
    tags,
    summary: 'Sell a plan at the counter and record its payment (admin)',
    security,
    request: { body: json(registry.register('SellMembershipRequest', sellMembershipSchema)) },
    responses: { 201: successResponse(Membership), 400: errorResponses[400], 409: errorResponses[409] },
  });
  registry.registerPath({
    method: 'post',
    path: '/memberships/{id}/checkups',
    tags,
    summary: 'Record one free health check-up as used (admin)',
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Membership), 400: errorResponses[400], 404: errorResponses[404] },
  });
}
