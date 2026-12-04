import { z } from 'zod';

import { bearerAuth, registerCrudDocs, registry, successResponse } from '../../core/openapi/registry.js';
import {
  createDiagnosticTestSchema,
  DiagnosticTestSchema,
  listDiagnosticTestsQuerySchema,
  updateDiagnosticTestSchema,
} from './diagnostic-test.validators.js';

export function registerDiagnosticsDocs() {
  registerCrudDocs({
    tag: 'Diagnostics',
    path: '/diagnostics/tests',
    entity: registry.register('DiagnosticTest', DiagnosticTestSchema),
    create: registry.register('CreateDiagnosticTestRequest', createDiagnosticTestSchema),
    update: registry.register('UpdateDiagnosticTestRequest', updateDiagnosticTestSchema),
    listQuery: listDiagnosticTestsQuerySchema,
    description: 'Filter by category and branch. Non-admins only receive active tests.',
  });
  registry.registerPath({
    method: 'get',
    path: '/diagnostics/tests/categories',
    tags: ['Diagnostics'],
    summary: 'Distinct test categories',
    security: [{ [bearerAuth.name]: [] }],
    responses: { 200: successResponse(z.array(z.string())) },
  });
}
