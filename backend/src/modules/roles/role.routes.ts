import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { roleController } from './role.controller.js';
import { createRoleSchema, updateRoleSchema } from './role.validators.js';

/** Mounted at /roles: the admin panel's Roles & permissions. */
export const roleRouter = Router();

roleRouter.use(authenticate);

// Reading roles is needed to assign one to a staff account too.
roleRouter.get('/permissions', requirePermission('users.view'), roleController.permissions);
roleRouter.get('/', requirePermission('users.view'), roleController.list);
roleRouter.get(
  '/:id',
  requirePermission('users.view'),
  validate({ params: idParamsSchema }),
  roleController.getById,
);
roleRouter.post(
  '/',
  requirePermission('roles.manage'),
  validate({ body: createRoleSchema }),
  roleController.create,
);
roleRouter.patch(
  '/:id',
  requirePermission('roles.manage'),
  validate({ params: idParamsSchema, body: updateRoleSchema }),
  roleController.update,
);
roleRouter.delete(
  '/:id',
  requirePermission('roles.manage'),
  validate({ params: idParamsSchema }),
  roleController.remove,
);
