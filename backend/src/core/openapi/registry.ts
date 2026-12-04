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
} satisfies Record<number, ResponseConfig>;
