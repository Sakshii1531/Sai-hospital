import { Router } from 'express';

import { singleImageUpload } from '../../core/http/image-upload.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { bannerController } from './banner.controller.js';
import {
  createBannerSchema,
  listBannersQuerySchema,
  reorderBannersSchema,
  updateBannerSchema,
} from './banner.validators.js';

/** Largest accepted banner image (the admin panel uploads a cropped 1200×600 picture). */
export const BANNER_IMAGE_MAX_MB = 5;
const imageUpload = singleImageUpload('image', BANNER_IMAGE_MAX_MB);

export const bannerRouter = Router();

// Public: the app lists active banners. Every other route below checks a permission.
bannerRouter.use(optionalAuthenticate);
bannerRouter.get('/', validate({ query: listBannersQuerySchema }), bannerController.list);
bannerRouter.put('/order', requirePermission('content.manage'), validate({ body: reorderBannersSchema }), bannerController.reorder);
bannerRouter.get('/:id', validate({ params: idParamsSchema }), bannerController.getById);
// Multipart: the `image` file plus the text fields. The upload is parsed before validation.
bannerRouter.post(
  '/',
  requirePermission('content.manage'),
  imageUpload,
  validate({ body: createBannerSchema }),
  bannerController.create,
);
bannerRouter.patch(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema, body: updateBannerSchema }),
  bannerController.update,
);
bannerRouter.put(
  '/:id/image',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema }),
  imageUpload,
  bannerController.setImage,
);
bannerRouter.delete('/:id', requirePermission('content.manage'), validate({ params: idParamsSchema }), bannerController.remove);
