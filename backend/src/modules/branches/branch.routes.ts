import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { branchController } from './branch.controller.js';
import { createBranchSchema, listBranchesQuerySchema, updateBranchSchema } from './branch.validators.js';

export const branchRouter = Router();

// Public catalogue: anyone may read; every other route below checks a permission.
branchRouter.use(optionalAuthenticate);
branchRouter.get('/', validate({ query: listBranchesQuerySchema }), branchController.list);
branchRouter.get('/:id', validate({ params: idParamsSchema }), branchController.getById);
branchRouter.post(
  '/',
  requirePermission('doctors.manage'),
  validate({ body: createBranchSchema }),
  branchController.create,
);
branchRouter.patch(
  '/:id',
  requirePermission('doctors.manage'),
  validate({ params: idParamsSchema, body: updateBranchSchema }),
  branchController.update,
);
