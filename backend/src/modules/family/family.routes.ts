import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, authorize } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { familyController } from './family.controller.js';
import { createFamilyMemberSchema, updateFamilyMemberSchema } from './family.validators.js';

/** A patient's own family members (people they book for). */
export const familyRouter = Router();

familyRouter.use(authenticate, authorize('patient'));
familyRouter.get('/', familyController.list);
familyRouter.post('/', validate({ body: createFamilyMemberSchema }), familyController.create);
familyRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateFamilyMemberSchema }),
  familyController.update,
);
familyRouter.delete('/:id', validate({ params: idParamsSchema }), familyController.remove);
