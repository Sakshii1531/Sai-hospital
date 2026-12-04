import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { branchController } from './branch.controller.js';
import { createBranchSchema, listBranchesQuerySchema, updateBranchSchema } from './branch.validators.js';

export const branchRouter = Router();

// Public catalogue: anyone may read; every other route below calls authorize().
branchRouter.use(optionalAuthenticate);
branchRouter.get('/', validate({ query: listBranchesQuerySchema }), branchController.list);
branchRouter.get('/:id', validate({ params: idParamsSchema }), branchController.getById);
branchRouter.post('/', authorize('admin'), validate({ body: createBranchSchema }), branchController.create);
branchRouter.patch(
  '/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateBranchSchema }),
  branchController.update,
);
