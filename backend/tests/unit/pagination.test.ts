import { describe, expect, it } from 'vitest';

import { buildPaginationMeta, paginationQuerySchema, toSkip } from '../../src/core/http/pagination.js';

describe('pagination', () => {
  it('applies defaults and coerces query strings', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(paginationQuerySchema.parse({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10 });
  });

  it('caps the page size', () => {
    expect(paginationQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });

  it('computes skip and meta', () => {
    expect(toSkip({ page: 3, limit: 10 })).toBe(20);
    expect(buildPaginationMeta({ page: 1, limit: 10 }, 25)).toEqual({
      page: 1,
      limit: 10,
      total: 25,
      totalPages: 3,
    });
  });
});
