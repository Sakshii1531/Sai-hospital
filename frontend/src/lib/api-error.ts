import { isAxiosError } from 'axios';

import type { ApiErrorBody } from '@/types/api';

type ErrorCode = ApiErrorBody['code'] | 'NETWORK_ERROR' | 'UNKNOWN_ERROR';

export interface FieldIssue {
  path: string;
  message: string;
}

/** The only error type UI code ever sees from the API layer. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(params: {
    status: number;
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.requestId = params.requestId;
  }

  /** Field-level issues from a 422 response, for mapping onto form fields. */
  get fieldIssues(): FieldIssue[] {
    if (this.code !== 'VALIDATION_ERROR' || !Array.isArray(this.details)) return [];
    return this.details.filter(
      (d): d is FieldIssue => typeof d?.path === 'string' && typeof d?.message === 'string',
    );
  }
}

const isErrorEnvelope = (data: unknown): data is { error: ApiErrorBody } =>
  typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'object';

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (isAxiosError(error)) {
    if (!error.response) {
      return new ApiError({
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the server. Check your connection and try again.',
      });
    }
    const { status, data } = error.response;
    if (isErrorEnvelope(data)) return new ApiError({ status, ...data.error });
    // No answer from the API itself: the proxy in front of it says it is down or restarting.
    if (status >= 502 && status <= 504) {
      return new ApiError({
        status,
        code: 'NETWORK_ERROR',
        message: 'The server is not responding right now. Wait a moment and try again.',
      });
    }
  }

  return new ApiError({
    status: 0,
    code: 'UNKNOWN_ERROR',
    message: 'Something went wrong. Please try again.',
  });
}

/** One message for the whole form: for a refused field, what's wrong with it. */
export const getErrorMessage = (error: unknown) => {
  const apiError = toApiError(error);
  return apiError.fieldIssues[0]?.message ?? apiError.message;
};
