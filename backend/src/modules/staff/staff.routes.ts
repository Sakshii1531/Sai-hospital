import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { staffController } from './staff.controller.js';
import {
  createStaffSchema,
  listStaffQuerySchema,
  setStaffPasswordSchema,
  updateStaffSchema,
} from './staff.validators.js';

/** Mounted at /staff: the admin panel's staff accounts (Users / Staff). */
export const staffRouter = Router();

staffRouter.use(authenticate);

staffRouter.get(
  '/',
  requirePermission('users.view'),
  validate({ query: listStaffQuerySchema }),
  staffController.list,
);
staffRouter.post(
  '/',
  requirePermission('users.manage'),
  validate({ body: createStaffSchema }),
  staffController.create,
);
staffRouter.get(
  '/:id',
  requirePermission('users.view'),
  validate({ params: idParamsSchema }),
  staffController.getById,
);
staffRouter.patch(
  '/:id',
  requirePermission('users.manage'),
  validate({ params: idParamsSchema, body: updateStaffSchema }),
  staffController.update,
);
staffRouter.post(
  '/:id/password',
  requirePermission('users.manage'),
  validate({ params: idParamsSchema, body: setStaffPasswordSchema }),
  staffController.setPassword,
);
