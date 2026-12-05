import { Router } from 'express';

import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { faqController } from './faq.controller.js';
import {
  createFaqSchema,
  listFaqsQuerySchema,
  reorderFaqsSchema,
  updateFaqSchema,
} from './faq.validators.js';

export const faqRouter = Router();

// Public: the website lists active FAQs. Every other route below calls authorize().
faqRouter.use(optionalAuthenticate);
faqRouter.get('/', validate({ query: listFaqsQuerySchema }), faqController.list);
faqRouter.put('/order', authorize('admin'), validate({ body: reorderFaqsSchema }), faqController.reorder);
faqRouter.get('/:id', validate({ params: idParamsSchema }), faqController.getById);
faqRouter.post('/', authorize('admin'), validate({ body: createFaqSchema }), faqController.create);
faqRouter.patch(
  '/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateFaqSchema }),
  faqController.update,
);
faqRouter.delete('/:id', authorize('admin'), validate({ params: idParamsSchema }), faqController.remove);
