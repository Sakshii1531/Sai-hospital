import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';

import { ApiError, toApiError } from './api-error';

const axiosErrorWith = (status: number, data: unknown) =>
  new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    data,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

describe('toApiError', () => {
  it('reads the backend error envelope', () => {
    const error = toApiError(
      axiosErrorWith(422, {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: [{ path: 'email', message: 'Invalid email address' }],
          requestId: 'req-1',
        },
      }),
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, code: 'VALIDATION_ERROR', requestId: 'req-1' });
    expect(error.fieldIssues).toEqual([{ path: 'email', message: 'Invalid email address' }]);
  });

  it('treats a missing response as a network error', () => {
    const error = toApiError(new AxiosError('Network Error', 'ERR_NETWORK'));
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('falls back to a generic error for anything else', () => {
    expect(toApiError(new Error('boom')).code).toBe('UNKNOWN_ERROR');
  });
});
