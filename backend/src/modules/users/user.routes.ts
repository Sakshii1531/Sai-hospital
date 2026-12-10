import { Router } from 'express';

import { singleImageUpload } from '../../core/http/image-upload.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, requireAnyPermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { userController } from './user.controller.js';
import { listUsersQuerySchema, updateProfileSchema } from './user.validators.js';

/** Largest accepted profile photo. */
export const USER_PHOTO_MAX_MB = 2;

export const userRouter = Router();

userRouter.use(authenticate);

userRouter.get('/me', userController.me);
userRouter.patch('/me', validate({ body: updateProfileSchema }), userController.updateMe);
userRouter.put('/me/photo', singleImageUpload('photo', USER_PHOTO_MAX_MB), userController.setMyPhoto);
userRouter.delete('/me/photo', userController.removeMyPhoto);
// Patient accounts: the Patients page, and picking a patient when booking or billing at the desk.
const patientLookup = requireAnyPermission(
  'patients.view',
  'appointments.manage',
  'lab_orders.manage',
  'memberships.manage',
  'payments.manage',
  'home_collection.manage',
);
userRouter.get('/', patientLookup, validate({ query: listUsersQuerySchema }), userController.list);
userRouter.get('/:id', patientLookup, validate({ params: idParamsSchema }), userController.getById);
