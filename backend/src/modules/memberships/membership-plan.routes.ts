import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { membershipController } from './membership.controller.js';
import {
  listMembershipsQuerySchema,
  purchaseMembershipSchema,
  sellMembershipSchema,
} from './membership.validators.js';
import { membershipPlanController } from './membership-plan.controller.js';
import {
  createMembershipPlanSchema,
  listMembershipPlansQuerySchema,
  updateMembershipPlanSchema,
} from './membership-plan.validators.js';

/** Mounted at /memberships: plans (catalogue) and patients' memberships. */
export const membershipsRouter = Router();

// Public catalogue: anyone may read; every other route below calls authorize().
membershipsRouter.use(optionalAuthenticate);
membershipsRouter.get(
  '/plans',
  validate({ query: listMembershipPlansQuerySchema }),
  membershipPlanController.list,
);
membershipsRouter.get('/plans/:id', validate({ params: idParamsSchema }), membershipPlanController.getById);
membershipsRouter.post(
  '/plans',
  authorize('admin'),
  validate({ body: createMembershipPlanSchema }),
  membershipPlanController.create,
);
membershipsRouter.patch(
  '/plans/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateMembershipPlanSchema }),
  membershipPlanController.update,
);

// Patients' memberships
membershipsRouter.post(
  '/purchase',
  authorize('patient'),
  validate({ body: purchaseMembershipSchema }),
  membershipController.purchase,
);
membershipsRouter.get('/mine', authorize('patient'), membershipController.listMine);
membershipsRouter.get(
  '/',
  authorize('admin'),
  validate({ query: listMembershipsQuerySchema }),
  membershipController.list,
);
membershipsRouter.post(
  '/',
  authorize('admin'),
  validate({ body: sellMembershipSchema }),
  membershipController.sell,
);
membershipsRouter.post(
  '/:id/checkups',
  authorize('admin'),
  validate({ params: idParamsSchema }),
  membershipController.useCheckup,
);
