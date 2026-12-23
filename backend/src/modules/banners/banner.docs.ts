import { z } from 'zod';

import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  BannerSchema,
  createBannerSchema,
  listBannersQuerySchema,
  reorderBannersSchema,
  updateBannerSchema,
} from './banner.validators.js';

export function registerBannerDocs() {
  const Banner = registry.register('Banner', BannerSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Banners'];
  const id = z.object({ id: z.string() });
  const image = z.string().openapi({ format: 'binary' });

  registry.registerPath({
    method: 'get',
    path: '/banners',
    tags,
    summary: 'List banners',
    description:
      "The mobile app home screen's carousel, in display order. Non-admins only receive active banners.",
    request: { query: listBannersQuerySchema },
    responses: { 200: paginatedResponse(Banner), 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'get',
    path: '/banners/{id}',
    tags,
    summary: 'Get one',
    request: { params: id },
    responses: { 200: successResponse(Banner), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/banners',
    tags,
    summary:
      'Add a banner: a JPG, PNG or WebP image (2:1, up to 5 MB), an optional one for phones (3:2) and optional caption and link (admin)',
    security,
    request: {
      body: {
        content: {
          'multipart/form-data': {
            schema: registry.register(
              'CreateBannerRequest',
              createBannerSchema.extend({ image, mobileImage: image.optional() }),
            ),
          },
        },
      },
    },
    responses: {
      201: successResponse(Banner),
      400: errorResponses[400],
      403: errorResponses[403],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/banners/{id}',
    tags,
    summary: 'Edit the caption or link, or show/hide it; "" clears a text field (admin)',
    security,
    request: {
      params: id,
      body: {
        content: {
          'application/json': { schema: registry.register('UpdateBannerRequest', updateBannerSchema) },
        },
      },
    },
    responses: {
      200: successResponse(Banner),
      403: errorResponses[403],
      404: errorResponses[404],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/banners/{id}/image',
    tags,
    summary: "Replace the banner's image (admin)",
    security,
    request: {
      params: id,
      body: { content: { 'multipart/form-data': { schema: z.object({ image }) } } },
    },
    responses: {
      200: successResponse(Banner),
      400: errorResponses[400],
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/banners/{id}/mobile-image',
    tags,
    summary: 'Set or replace the picture shown on phones (3:2) (admin)',
    security,
    request: {
      params: id,
      body: { content: { 'multipart/form-data': { schema: z.object({ image }) } } },
    },
    responses: {
      200: successResponse(Banner),
      400: errorResponses[400],
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/banners/{id}/mobile-image',
    tags,
    summary: 'Remove the phone picture; phones then show the main one (admin)',
    security,
    request: { params: id },
    responses: { 200: successResponse(Banner), 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'delete',
    path: '/banners/{id}',
    tags,
    summary: 'Delete, with its image (admin)',
    security,
    request: { params: id },
    responses: { 204: { description: 'Deleted' }, 403: errorResponses[403], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'put',
    path: '/banners/order',
    tags,
    summary: 'Set the display order: every banner id, first to last (admin)',
    security,
    request: {
      body: {
        content: {
          'application/json': { schema: registry.register('ReorderBannersRequest', reorderBannersSchema) },
        },
      },
    },
    responses: {
      200: successResponse(z.array(Banner)),
      403: errorResponses[403],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
}
