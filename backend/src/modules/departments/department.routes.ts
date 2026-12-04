import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { departmentController } from './department.controller.js';
import {
  createDepartmentSchema,
  listDepartmentsQuerySchema,
  updateDepartmentSchema,
} from './department.validators.js';

export const departmentRouter = Router();

// Public catalogue: anyone may read; every other route below calls authorize().
departmentRouter.use(optionalAuthenticate);
departmentRouter.get('/', validate({ query: listDepartmentsQuerySchema }), departmentController.list);
departmentRouter.get('/:id', validate({ params: idParamsSchema }), departmentController.getById);
departmentRouter.post(
  '/',
  authorize('admin'),
  validate({ body: createDepartmentSchema }),
  departmentController.create,
);
departmentRouter.patch(
  '/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateDepartmentSchema }),
  departmentController.update,
);
