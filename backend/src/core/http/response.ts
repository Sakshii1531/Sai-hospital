import type { Response } from 'express';

import type { ErrorCode } from '../errors.js';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Every successful response: `{ success: true, data, meta? }` */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

/** Every failed response: `{ success: false, error: { code, message, details?, requestId? } }` */
export interface ApiFailure {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  options: { status?: number; meta?: PaginationMeta } = {},
) {
  const body: ApiSuccess<T> = { success: true, data };
  if (options.meta) body.meta = options.meta;
  return res.status(options.status ?? 200).json(body);
}

export function sendNoContent(res: Response) {
  return res.status(204).end();
}
