import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { errorHandler } from '../../src/core/middleware/error-handler.js';

function run(err: unknown) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), headersSent: false };
  const req = { id: 'req-1', method: 'POST', originalUrl: '/x', log: { error: vi.fn(), warn: vi.fn() } };
  errorHandler(err, req as unknown as Request, res as unknown as Response, vi.fn());
  return { status: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
}

describe('errorHandler: database duplicate keys', () => {
  it('names the field a uniqueness rule refused', () => {
    const { status, body } = run({ code: 11000, keyPattern: { email: 1 }, keyValue: { email: 'a@b.c' } });
    expect(status).toBe(409);
    expect(body.error.message).toBe('Another record already uses this email');
    expect(body.error.details).toEqual([
      { path: 'email', message: 'Another record already uses this email' },
    ]);
  });

  it('falls back to a generic conflict when the field is unknown', () => {
    const { status, body } = run({ code: 11000 });
    expect(status).toBe(409);
    expect(body.error.message).toBe('Resource already exists');
  });
});
