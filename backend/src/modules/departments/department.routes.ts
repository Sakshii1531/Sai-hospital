import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { departmentController } from './department.controller.js';
import {
  createDepartmentSchema,
  listDepartmentsQuerySchema,
  updateDepartmentSchema,
} from './department.validators.js';

export const departmentRouter = Router();

// Public catalogue: anyone may read; every other route below checks a permission.
departmentRouter.use(optionalAuthenticate);
departmentRouter.get('/', validate({ query: listDepartmentsQuerySchema }), departmentController.list);
departmentRouter.get('/:id', validate({ params: idParamsSchema }), departmentController.getById);
departmentRouter.post(
  '/',
  requirePermission('doctors.manage'),
  validate({ body: createDepartmentSchema }),
  departmentController.create,
);
departmentRouter.patch(
  '/:id',
  requirePermission('doctors.manage'),
  validate({ params: idParamsSchema, body: updateDepartmentSchema }),
  departmentController.update,
);
