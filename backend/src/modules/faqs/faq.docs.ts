import { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  registerCrudDocs,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  createFaqSchema,
  FaqSchema,
  listFaqsQuerySchema,
  reorderFaqsSchema,
  updateFaqSchema,
} from './faq.validators.js';

export function registerFaqDocs() {
  const Faq = registry.register('Faq', FaqSchema);
  registerCrudDocs({
    tag: 'FAQs',
    path: '/faqs',
    entity: Faq,
    create: registry.register('CreateFaqRequest', createFaqSchema),
    update: registry.register('UpdateFaqRequest', updateFaqSchema),
    listQuery: listFaqsQuerySchema,
    description: 'Sorted by display order. Non-admins only receive active FAQs.',
  });
  const security = [{ [bearerAuth.name]: [] }];
  registry.registerPath({
    method: 'delete',
    path: '/faqs/{id}',
    tags: ['FAQs'],
    summary: 'Delete (admin)',
    security,
    request: { params: z.object({ id: z.string() }) },
    responses: { 204: { description: 'Deleted' }, 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'put',
    path: '/faqs/order',
    tags: ['FAQs'],
    summary: 'Set the display order: every FAQ id, first to last (admin)',
    security,
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('ReorderFaqsRequest', reorderFaqsSchema) },
        },
      },
    },
    responses: {
      200: successResponse(z.array(Faq)),
      403: errorResponses[403],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
}
