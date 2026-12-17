import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { reviewController } from './review.controller.js';
import {
  createReviewSchema,
  editReviewSchema,
  listReviewsQuerySchema,
  reorderReviewsSchema,
  updateReviewSchema,
  writeReviewSchema,
} from './review.validators.js';

export const reviewRouter = Router();

// Public: the website lists the shown reviews. Every other route below checks who is asking.
reviewRouter.use(optionalAuthenticate);
reviewRouter.get('/', validate({ query: listReviewsQuerySchema }), reviewController.list);

// Patients: their reviews of their own completed bookings.
reviewRouter.get('/mine', authorize('patient'), reviewController.mine);
reviewRouter.post(
  '/mine',
  authorize('patient'),
  validate({ body: writeReviewSchema }),
  reviewController.write,
);
reviewRouter.patch(
  '/mine/:id',
  authorize('patient'),
  validate({ params: idParamsSchema, body: editReviewSchema }),
  reviewController.edit,
);

reviewRouter.put(
  '/order',
  requirePermission('content.manage'),
  validate({ body: reorderReviewsSchema }),
  reviewController.reorder,
);
reviewRouter.get('/:id', validate({ params: idParamsSchema }), reviewController.getById);
reviewRouter.post(
  '/',
  requirePermission('content.manage'),
  validate({ body: createReviewSchema }),
  reviewController.create,
);
reviewRouter.patch(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema, body: updateReviewSchema }),
  reviewController.update,
);
reviewRouter.delete(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema }),
  reviewController.remove,
);
