import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { reviewController } from './review.controller.js';
import {
  createReviewSchema,
  listReviewsQuerySchema,
  reorderReviewsSchema,
  updateReviewSchema,
} from './review.validators.js';

export const reviewRouter = Router();

// Public: the website lists active reviews. Every other route below checks a permission.
reviewRouter.use(optionalAuthenticate);
reviewRouter.get('/', validate({ query: listReviewsQuerySchema }), reviewController.list);
reviewRouter.put('/order', requirePermission('content.manage'), validate({ body: reorderReviewsSchema }), reviewController.reorder);
reviewRouter.get('/:id', validate({ params: idParamsSchema }), reviewController.getById);
reviewRouter.post('/', requirePermission('content.manage'), validate({ body: createReviewSchema }), reviewController.create);
reviewRouter.patch(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema, body: updateReviewSchema }),
  reviewController.update,
);
reviewRouter.delete('/:id', requirePermission('content.manage'), validate({ params: idParamsSchema }), reviewController.remove);
