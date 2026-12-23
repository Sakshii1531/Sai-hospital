import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { faqController } from './faq.controller.js';
import {
  createFaqSchema,
  listFaqsQuerySchema,
  reorderFaqsSchema,
  updateFaqSchema,
} from './faq.validators.js';

export const faqRouter = Router();

// Public: the website lists active FAQs. Every other route below checks a permission.
faqRouter.use(optionalAuthenticate);
faqRouter.get('/', validate({ query: listFaqsQuerySchema }), faqController.list);
faqRouter.put(
  '/order',
  requirePermission('content.manage'),
  validate({ body: reorderFaqsSchema }),
  faqController.reorder,
);
faqRouter.get('/:id', validate({ params: idParamsSchema }), faqController.getById);
faqRouter.post(
  '/',
  requirePermission('content.manage'),
  validate({ body: createFaqSchema }),
  faqController.create,
);
faqRouter.patch(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema, body: updateFaqSchema }),
  faqController.update,
);
faqRouter.delete(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema }),
  faqController.remove,
);
