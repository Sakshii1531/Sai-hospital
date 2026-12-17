import { extendZodWithOpenApi, OpenAPIRegistry, type ResponseConfig } from '@asteasolutions/zod-to-openapi';
import { z, type ZodType } from 'zod';

import { ErrorCode } from '../errors.js';

// Adds .openapi() to Zod schemas (used by registry.register for named components).
extendZodWithOpenApi(z);

/**
 * Single registry for the whole API. Each module contributes its paths from a
 * `*.docs.ts` file, reusing the same Zod schemas the routes validate with,
 * so docs and validation cannot drift apart.
 */
export const registry = new OpenAPIRegistry();

export const bearerAuth = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

export const PaginationMetaSchema = registry.register(
  'PaginationMeta',
  z.object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  }),
);

export const ApiErrorSchema = registry.register(
  'ApiError',
  z.object({
    success: z.literal(false),
    error: z.object({
      code: z.enum(Object.values(ErrorCode) as [ErrorCode, ...ErrorCode[]]),
      message: z.string(),
      details: z.unknown().optional(),
      requestId: z.string().optional(),
    }),
  }),
);

export const successResponse = (data: ZodType, description = 'Success'): ResponseConfig => ({
  description,
  content: {
    'application/json': { schema: z.object({ success: z.literal(true), data }) },
  },
});

export const paginatedResponse = (item: ZodType, description = 'Success'): ResponseConfig => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ success: z.literal(true), data: z.array(item), meta: PaginationMetaSchema }),
    },
  },
});

const errorResponse = (description: string): ResponseConfig => ({
  description,
  content: { 'application/json': { schema: ApiErrorSchema } },
});

export const errorResponses = {
  400: errorResponse('Bad request'),
  401: errorResponse('Not authenticated'),
  403: errorResponse('Not allowed'),
  404: errorResponse('Not found'),
  409: errorResponse('Conflict'),
  422: errorResponse('Validation failed'),
  429: errorResponse('Too many requests'),
  503: errorResponse('Service unavailable'),
} satisfies Record<number, ResponseConfig>;

/**
 * Documents the standard catalogue endpoints of a resource in one call:
 * GET list, GET by id, POST (admin), PATCH (admin).
 */
export function registerCrudDocs(opts: {
  tag: string;
  path: string;
  entity: ZodType;
  create: ZodType;
  update: ZodType;
  listQuery: z.ZodObject;
  description?: string;
}) {
  const security = [{ [bearerAuth.name]: [] }];
  const id = z.object({ id: z.string() });
  const body = (schema: ZodType) => ({ content: { 'application/json': { schema } } });

  registry.registerPath({
    method: 'get',
    path: opts.path,
    tags: [opts.tag],
    summary: `List ${opts.tag.toLowerCase()}`,
    description: opts.description ?? 'Non-admins only receive active records.',
    security,
    request: { query: opts.listQuery },
    responses: { 200: paginatedResponse(opts.entity), 401: errorResponses[401], 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'get',
    path: `${opts.path}/{id}`,
    tags: [opts.tag],
    summary: 'Get one',
    security,
    request: { params: id },
    responses: { 200: successResponse(opts.entity), 401: errorResponses[401], 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: opts.path,
    tags: [opts.tag],
    summary: 'Create (admin)',
    security,
    request: { body: body(opts.create) },
    responses: {
      201: successResponse(opts.entity, 'Created'),
      403: errorResponses[403],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
  registry.registerPath({
    method: 'patch',
    path: `${opts.path}/{id}`,
    tags: [opts.tag],
    summary: 'Update or (de)activate (admin)',
    security,
    request: { params: id, body: body(opts.update) },
    responses: {
      200: successResponse(opts.entity),
      403: errorResponses[403],
      404: errorResponses[404],
      409: errorResponses[409],
      422: errorResponses[422],
    },
  });
}
