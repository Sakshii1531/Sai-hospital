import { Router } from 'express';

import { singleImageUpload } from '../../core/http/image-upload.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { optionalAuthenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { blogController } from './blog.controller.js';
import {
  blogRefParamsSchema,
  createBlogSchema,
  listBlogsQuerySchema,
  updateBlogSchema,
} from './blog.validators.js';

/** Largest accepted cover picture (the admin panel uploads a cropped 1200×675 picture). */
export const BLOG_IMAGE_MAX_MB = 5;
const imageUpload = singleImageUpload('image', BLOG_IMAGE_MAX_MB);

export const blogRouter = Router();

// Public: published articles. Staff also see drafts. Every change needs content.manage.
blogRouter.use(optionalAuthenticate);
blogRouter.get('/', validate({ query: listBlogsQuerySchema }), blogController.list);
blogRouter.get('/categories', blogController.categories);
blogRouter.get('/:ref', validate({ params: blogRefParamsSchema }), blogController.get);
blogRouter.post(
  '/',
  requirePermission('content.manage'),
  validate({ body: createBlogSchema }),
  blogController.create,
);
blogRouter.patch(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema, body: updateBlogSchema }),
  blogController.update,
);
blogRouter.put(
  '/:id/image',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema }),
  imageUpload,
  blogController.setImage,
);
blogRouter.delete(
  '/:id',
  requirePermission('content.manage'),
  validate({ params: idParamsSchema }),
  blogController.remove,
);
