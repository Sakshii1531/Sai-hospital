import { Router } from 'express';

import { singleImageUpload } from '../../core/http/image-upload.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { announcementController } from './announcement.controller.js';
import {
  createAnnouncementSchema,
  listAnnouncementsQuerySchema,
  reorderAnnouncementsSchema,
  updateAnnouncementSchema,
} from './announcement.validators.js';

/** Largest accepted image (the admin panel uploads a cropped 1200×600 picture). */
export const ANNOUNCEMENT_IMAGE_MAX_MB = 5;
const imageUpload = singleImageUpload('image', ANNOUNCEMENT_IMAGE_MAX_MB);
const manage = requirePermission('content.manage');

export const announcementRouter = Router();

// Public: the site lists what is live. Every other route below checks a permission.
announcementRouter.use(optionalAuthenticate);
announcementRouter.get('/', validate({ query: listAnnouncementsQuerySchema }), announcementController.list);
announcementRouter.put(
  '/order',
  manage,
  validate({ body: reorderAnnouncementsSchema }),
  announcementController.reorder,
);
announcementRouter.get('/:id', validate({ params: idParamsSchema }), announcementController.getById);
announcementRouter.post(
  '/',
  manage,
  validate({ body: createAnnouncementSchema }),
  announcementController.create,
);
announcementRouter.patch(
  '/:id',
  manage,
  validate({ params: idParamsSchema, body: updateAnnouncementSchema }),
  announcementController.update,
);
announcementRouter.put(
  '/:id/image',
  manage,
  validate({ params: idParamsSchema }),
  imageUpload,
  announcementController.setImage,
);
announcementRouter.delete(
  '/:id/image',
  manage,
  validate({ params: idParamsSchema }),
  announcementController.removeImage,
);
announcementRouter.delete(
  '/:id',
  manage,
  validate({ params: idParamsSchema }),
  announcementController.remove,
);
