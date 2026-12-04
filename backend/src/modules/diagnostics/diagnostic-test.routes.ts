import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { diagnosticTestController } from './diagnostic-test.controller.js';
import {
  createDiagnosticTestSchema,
  listDiagnosticTestsQuerySchema,
  updateDiagnosticTestSchema,
} from './diagnostic-test.validators.js';

/** Mounted at /diagnostics. Orders and reports will live beside `/tests` (phase 2). */
export const diagnosticsRouter = Router();

// Public catalogue: anyone may read; every other route below calls authorize().
diagnosticsRouter.use(optionalAuthenticate);
diagnosticsRouter.get(
  '/tests',
  validate({ query: listDiagnosticTestsQuerySchema }),
  diagnosticTestController.list,
);
diagnosticsRouter.get('/tests/categories', diagnosticTestController.categories);
diagnosticsRouter.get('/tests/:id', validate({ params: idParamsSchema }), diagnosticTestController.getById);
diagnosticsRouter.post(
  '/tests',
  authorize('admin'),
  validate({ body: createDiagnosticTestSchema }),
  diagnosticTestController.create,
);
diagnosticsRouter.patch(
  '/tests/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateDiagnosticTestSchema }),
  diagnosticTestController.update,
);
