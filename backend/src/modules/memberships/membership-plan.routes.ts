import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { memberVerifyRateLimiter } from '../../core/middleware/security.js';
import { validate } from '../../core/middleware/validate.js';
import { membershipController } from './membership.controller.js';
import {
  cancelMembershipSchema,
  checkMembershipSchema,
  listMembershipsQuerySchema,
  memberNoParamsSchema,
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

// Public catalogue: anyone may read; every other route below checks a permission.
membershipsRouter.use(optionalAuthenticate);
membershipsRouter.get(
  '/plans',
  validate({ query: listMembershipPlansQuerySchema }),
  membershipPlanController.list,
);
membershipsRouter.get('/plans/:id', validate({ params: idParamsSchema }), membershipPlanController.getById);
membershipsRouter.post(
  '/plans',
  requirePermission('memberships.manage'),
  validate({ body: createMembershipPlanSchema }),
  membershipPlanController.create,
);
membershipsRouter.patch(
  '/plans/:id',
  requirePermission('memberships.manage'),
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
// Public: what a scanned membership card links to. Status, tier and dates only.
membershipsRouter.get(
  '/verify/:memberNo',
  memberVerifyRateLimiter,
  validate({ params: memberNoParamsSchema }),
  membershipController.verify,
);
// The booking form: can I use this member ID here?
membershipsRouter.post(
  '/check',
  authorize('patient'),
  memberVerifyRateLimiter,
  validate({ body: checkMembershipSchema }),
  membershipController.check,
);
membershipsRouter.get(
  '/',
  requirePermission('memberships.view'),
  validate({ query: listMembershipsQuerySchema }),
  membershipController.list,
);
membershipsRouter.post(
  '/',
  requirePermission('memberships.manage'),
  validate({ body: sellMembershipSchema }),
  membershipController.sell,
);
membershipsRouter.post(
  '/:id/checkups',
  requirePermission('memberships.manage'),
  validate({ params: idParamsSchema }),
  membershipController.useCheckup,
);
membershipsRouter.get(
  '/:id',
  requirePermission('memberships.view'),
  validate({ params: idParamsSchema }),
  membershipController.details,
);
membershipsRouter.post(
  '/:id/cancel',
  requirePermission('memberships.manage'),
  validate({ params: idParamsSchema, body: cancelMembershipSchema }),
  membershipController.cancel,
);
