import { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  registerCrudDocs,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  createReviewSchema,
  ReviewSchema,
  listReviewsQuerySchema,
  reorderReviewsSchema,
  updateReviewSchema,
} from './review.validators.js';

export function registerReviewDocs() {
  const Review = registry.register('Review', ReviewSchema);
  registerCrudDocs({
    tag: 'Reviews',
    path: '/reviews',
    entity: Review,
    create: registry.register('CreateReviewRequest', createReviewSchema),
    update: registry.register('UpdateReviewRequest', updateReviewSchema),
    listQuery: listReviewsQuerySchema,
    description: 'Sorted by display order. Non-admins only receive active reviews.',
  });
  const security = [{ [bearerAuth.name]: [] }];
  registry.registerPath({
    method: 'delete',
    path: '/reviews/{id}',
    tags: ['Reviews'],
    summary: 'Delete (admin)',
    security,
    request: { params: z.object({ id: z.string() }) },
    responses: { 204: { description: 'Deleted' }, 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'put',
    path: '/reviews/order',
    tags: ['Reviews'],
    summary: 'Set the display order: every review id, first to last (admin)',
    security,
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('ReorderReviewsRequest', reorderReviewsSchema) },
        },
      },
    },
    responses: {
      200: successResponse(z.array(Review)),
      403: errorResponses[403],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
}
