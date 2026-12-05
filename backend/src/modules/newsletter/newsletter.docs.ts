import { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  listSubscribersQuerySchema,
  subscribeSchema,
  SubscriberSchema,
  SubscribeResultSchema,
} from './newsletter.validators.js';

export function registerNewsletterDocs() {
  const Subscriber = registry.register('NewsletterSubscriber', SubscriberSchema);
  const security = [{ [bearerAuth.name]: [] }];
  registry.registerPath({
    method: 'post',
    path: '/newsletter/subscribers',
    tags: ['Newsletter'],
    summary: 'Sign up for the newsletter (public). Signing up twice is not an error.',
    request: {
      body: {
        content: { 'application/json': { schema: registry.register('SubscribeRequest', subscribeSchema) } },
      },
    },
    responses: {
      200: successResponse(registry.register('SubscribeResult', SubscribeResultSchema)),
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/newsletter/subscribers',
    tags: ['Newsletter'],
    summary: 'List subscribers, newest first (admin)',
    security,
    request: { query: listSubscribersQuerySchema },
    responses: { 200: paginatedResponse(Subscriber), 401: errorResponses[401], 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'delete',
    path: '/newsletter/subscribers/{id}',
    tags: ['Newsletter'],
    summary: 'Remove a subscriber (admin)',
    security,
    request: { params: z.object({ id: z.string() }) },
    responses: { 204: { description: 'Removed' }, 403: errorResponses[403], 404: errorResponses[404] },
  });
}
