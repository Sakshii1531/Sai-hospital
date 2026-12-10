import { Router } from 'express';

import { singleImageUpload } from '../../core/http/image-upload.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { aboutController } from './about.controller.js';
import {
  addGalleryImageSchema,
  reorderGallerySchema,
  updateAboutSchema,
  updateGalleryImageSchema,
} from './about.validators.js';

/** Largest accepted About us picture. */
export const ABOUT_IMAGE_MAX_MB = 5;
const imageUpload = singleImageUpload('image', ABOUT_IMAGE_MAX_MB);
const admin = [authenticate, requirePermission('content.manage')];

export const aboutRouter = Router();

// Public: the website's About us page. Everything else is for admins.
aboutRouter.get('/', aboutController.get);
aboutRouter.patch('/', ...admin, validate({ body: updateAboutSchema }), aboutController.update);
aboutRouter.put('/story-image', ...admin, imageUpload, aboutController.setStoryImage);
aboutRouter.delete('/story-image', ...admin, aboutController.removeStoryImage);
// Multipart: the `image` file plus an optional caption. The upload is parsed before validation.
aboutRouter.post(
  '/gallery',
  ...admin,
  imageUpload,
  validate({ body: addGalleryImageSchema }),
  aboutController.addGalleryImage,
);
aboutRouter.put(
  '/gallery/order',
  ...admin,
  validate({ body: reorderGallerySchema }),
  aboutController.reorderGallery,
);
aboutRouter.patch(
  '/gallery/:id',
  ...admin,
  validate({ params: idParamsSchema, body: updateGalleryImageSchema }),
  aboutController.updateGalleryImage,
);
aboutRouter.delete(
  '/gallery/:id',
  ...admin,
  validate({ params: idParamsSchema }),
  aboutController.removeGalleryImage,
);
