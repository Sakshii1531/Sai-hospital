import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, authorize } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { userController } from './user.controller.js';
import { listUsersQuerySchema } from './user.validators.js';

export const userRouter = Router();

userRouter.use(authenticate);

userRouter.get('/me', userController.me);
userRouter.get('/', authorize('admin'), validate({ query: listUsersQuerySchema }), userController.list);
userRouter.get('/:id', authorize('admin'), validate({ params: idParamsSchema }), userController.getById);
