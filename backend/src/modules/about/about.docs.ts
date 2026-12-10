import { z } from 'zod';

import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import {
  AboutPageSchema,
  addGalleryImageSchema,
  reorderGallerySchema,
  updateAboutSchema,
  updateGalleryImageSchema,
} from './about.validators.js';

export function registerAboutDocs() {
  const About = registry.register('AboutPage', AboutPageSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['About us'];
  const id = z.object({ id: z.string() });
  const image = z.string().openapi({ format: 'binary' });
  const adminErrors = { 401: errorResponses[401], 403: errorResponses[403] };
  const json = <T extends z.ZodType>(name: string, schema: T) => ({
    body: { content: { 'application/json': { schema: registry.register(name, schema) } } },
  });

  registry.registerPath({
    method: 'get',
    path: '/about',
    tags,
    summary: "The website's About us page: story, vision, mission, facilities, achievements and photos",
    responses: { 200: successResponse(About) },
  });
  registry.registerPath({
    method: 'patch',
    path: '/about',
    tags,
    summary: 'Edit the About us page (admin). "" clears a text; a list is replaced whole, in display order.',
    security,
    request: json('UpdateAboutRequest', updateAboutSchema),
    responses: { 200: successResponse(About), ...adminErrors, 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'put',
    path: '/about/story-image',
    tags,
    summary: 'Upload or replace the picture beside the story: JPG, PNG or WebP, up to 5 MB (admin)',
    security,
    request: { body: { content: { 'multipart/form-data': { schema: z.object({ image }) } } } },
    responses: { 200: successResponse(About), 400: errorResponses[400], ...adminErrors },
  });
  registry.registerPath({
    method: 'delete',
    path: '/about/story-image',
    tags,
    summary: 'Remove the picture beside the story (admin)',
    security,
    responses: { 200: successResponse(About), ...adminErrors },
  });
  registry.registerPath({
    method: 'post',
    path: '/about/gallery',
    tags,
    summary: 'Add a photo of the hospital (up to 12): JPG, PNG or WebP, up to 5 MB, optional caption (admin)',
    security,
    request: {
      body: {
        content: {
          'multipart/form-data': {
            schema: registry.register('AddAboutPhotoRequest', addGalleryImageSchema.extend({ image })),
          },
        },
      },
    },
    responses: {
      201: successResponse(About),
      400: errorResponses[400],
      ...adminErrors,
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'put',
    path: '/about/gallery/order',
    tags,
    summary: 'Reorder the photos: every photo id, in the new order (admin)',
    security,
    request: json('ReorderAboutPhotosRequest', reorderGallerySchema),
    responses: {
      200: successResponse(About),
      400: errorResponses[400],
      ...adminErrors,
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: '/about/gallery/{id}',
    tags,
    summary: 'Change a photo caption; "" removes it (admin)',
    security,
    request: { params: id, ...json('UpdateAboutPhotoRequest', updateGalleryImageSchema) },
    responses: {
      200: successResponse(About),
      ...adminErrors,
      404: errorResponses[404],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/about/gallery/{id}',
    tags,
    summary: 'Remove a photo (admin)',
    security,
    request: { params: id },
    responses: { 200: successResponse(About), ...adminErrors, 404: errorResponses[404] },
  });
}
