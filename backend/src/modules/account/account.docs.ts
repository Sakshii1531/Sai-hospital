import type { z } from 'zod';

import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import { OtpSentSchema } from '../auth/index.js';
import { DeletionCheckSchema, deleteAccountSchema } from './account.validators.js';

export function registerAccountDocs() {
  const Check = registry.register('DeletionCheck', DeletionCheckSchema);
  const DeleteRequest = registry.register('DeleteAccountRequest', deleteAccountSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const tags = ['Account'];

  registry.registerPath({
    method: 'get',
    path: '/account/deletion-check',
    tags,
    summary: 'What deleting the account would cancel, and anything that blocks it (patient)',
    security,
    responses: { 200: successResponse(Check) },
  });
  registry.registerPath({
    method: 'post',
    path: '/account/delete/code',
    tags,
    summary: 'Text the patient a 6-digit code to confirm deleting their account (patient)',
    security,
    responses: {
      200: successResponse(OtpSentSchema),
      400: errorResponses[400],
      429: errorResponses[429],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/account/delete',
    tags,
    summary:
      'Delete the patient’s own account: erases personal details, cancels unpaid visits and orders, signs out everywhere (patient)',
    security,
    request: { body: json(DeleteRequest) },
    responses: {
      204: { description: 'Account deleted' },
      400: errorResponses[400],
      422: errorResponses[422],
    },
  });
}
