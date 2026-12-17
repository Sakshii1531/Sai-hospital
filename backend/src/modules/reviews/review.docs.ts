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
  editReviewSchema,
  MyReviewSchema,
  writeReviewSchema,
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
    description:
      "The website gets the shown reviews in display order. Staff who manage content get every review, with who wrote it and about which booking; patients' reviews come newest first.",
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
    summary: 'Set the display order: every review shown on the website, first to last (admin)',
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

  const MyReview = registry.register('MyReview', MyReviewSchema);
  const patient = ['Reviews'];
  registry.registerPath({
    method: 'get',
    path: '/reviews/mine',
    tags: patient,
    summary: "The patient's reviews of their completed bookings (patient)",
    security,
    responses: {
      200: successResponse(z.array(MyReview)),
      401: errorResponses[401],
      403: errorResponses[403],
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/reviews/mine',
    tags: patient,
    summary:
      'Review a completed visit, video consultation, home visit, lab booking or home collection, once (patient)',
    description:
      'The doctor, branch and tests come from the booking. Up to 30 days after it was completed. Shown on the website only if the patient agrees and staff publish it.',
    security,
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('WriteReviewRequest', writeReviewSchema) },
        },
      },
    },
    responses: {
      201: successResponse(MyReview),
      400: errorResponses[400],
      404: errorResponses[404],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/reviews/mine/{id}',
    tags: patient,
    summary: 'Change your review, up to 30 days after the booking (patient)',
    description: 'A changed review comes off the website until staff look at it again.',
    security,
    request: {
      params: z.object({ id: z.string() }),
      body: {
        content: { 'application/json': { schema: registry.register('EditReviewRequest', editReviewSchema) } },
      },
    },
    responses: {
      200: successResponse(MyReview),
      400: errorResponses[400],
      404: errorResponses[404],
      422: errorResponses[422],
    },
  });
}
