import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { reviewController } from './review.controller.js';
import {
  createReviewSchema,
  listReviewsQuerySchema,
  reorderReviewsSchema,
  updateReviewSchema,
} from './review.validators.js';

export const reviewRouter = Router();

// Public: the website lists active reviews. Every other route below calls authorize().
reviewRouter.use(optionalAuthenticate);
reviewRouter.get('/', validate({ query: listReviewsQuerySchema }), reviewController.list);
reviewRouter.put('/order', authorize('admin'), validate({ body: reorderReviewsSchema }), reviewController.reorder);
reviewRouter.get('/:id', validate({ params: idParamsSchema }), reviewController.getById);
reviewRouter.post('/', authorize('admin'), validate({ body: createReviewSchema }), reviewController.create);
reviewRouter.patch(
  '/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateReviewSchema }),
  reviewController.update,
);
reviewRouter.delete('/:id', authorize('admin'), validate({ params: idParamsSchema }), reviewController.remove);
