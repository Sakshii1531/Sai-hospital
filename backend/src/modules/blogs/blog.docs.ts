import { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  BlogSchema,
  BlogSummarySchema,
  createBlogSchema,
  listBlogsQuerySchema,
  updateBlogSchema,
} from './blog.validators.js';

export function registerBlogDocs() {
  const Blog = registry.register('Blog', BlogSchema);
  const BlogSummary = registry.register('BlogSummary', BlogSummarySchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Blogs'];
  const id = z.object({ id: z.string() });
  const image = z.string().openapi({ format: 'binary' });

  registry.registerPath({
    method: 'get',
    path: '/blogs',
    tags,
    summary: 'List health articles, newest first',
    description: 'Visitors only receive published articles. Cards: no sections; open one for the full text.',
    request: { query: listBlogsQuerySchema },
    responses: { 200: paginatedResponse(BlogSummary), 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'get',
    path: '/blogs/categories',
    tags,
    summary: 'Categories in use, A to Z (published articles only, for visitors)',
    responses: { 200: successResponse(z.array(z.string())) },
  });
  registry.registerPath({
    method: 'get',
    path: '/blogs/{ref}',
    tags,
    summary: 'One article, by id or by its slug',
    request: { params: z.object({ ref: z.string() }) },
    responses: { 200: successResponse(Blog), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/blogs',
    tags,
    summary: 'Write an article; add its cover with PUT /blogs/{id}/image (admin)',
    security,
    request: {
      body: {
        content: { 'application/json': { schema: registry.register('CreateBlogRequest', createBlogSchema) } },
      },
    },
    responses: {
      201: successResponse(Blog),
      403: errorResponses[403],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/blogs/{id}',
    tags,
    summary: 'Edit, publish or unpublish an article (admin)',
    security,
    request: {
      params: id,
      body: {
        content: { 'application/json': { schema: registry.register('UpdateBlogRequest', updateBlogSchema) } },
      },
    },
    responses: {
      200: successResponse(Blog),
      403: errorResponses[403],
      404: errorResponses[404],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/blogs/{id}/image',
    tags,
    summary: "Set or replace the article's cover picture: JPG, PNG or WebP, up to 5 MB (admin)",
    security,
    request: {
      params: id,
      body: { content: { 'multipart/form-data': { schema: z.object({ image }) } } },
    },
    responses: {
      200: successResponse(Blog),
      400: errorResponses[400],
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/blogs/{id}',
    tags,
    summary: 'Delete an article and its cover (admin)',
    security,
    request: { params: id },
    responses: { 204: { description: 'Deleted' }, 403: errorResponses[403], 404: errorResponses[404] },
  });
}
