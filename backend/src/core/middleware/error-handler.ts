import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';

import { isProduction } from '../../config/env.js';
import { AppError, ErrorCode } from '../errors.js';
import type { ApiFailure } from '../http/response.js';
import { logger } from '../logger.js';

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (err instanceof ZodError) {
    return new AppError(
      422,
      ErrorCode.VALIDATION_ERROR,
      'Request validation failed',
      err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }

  if (err instanceof mongoose.Error.CastError) {
    return AppError.badRequest(`Invalid value for "${err.path}"`);
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return new AppError(
      422,
      ErrorCode.VALIDATION_ERROR,
      'Data validation failed',
      Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
    );
  }

  // MongoDB duplicate key
  if (typeof err === 'object' && err !== null && 'code' in err && err.code === 11000) {
    // Name the field, so the cause shows (and the form can mark it): "email", "mobile"...
    const field = Object.keys((err as { keyPattern?: Record<string, unknown> }).keyPattern ?? {})[0];
    if (!field) return AppError.conflict();
    const message = `Another record already uses this ${field}`;
    return new AppError(409, ErrorCode.CONFLICT, message, [{ path: field, message }]);
  }

  // Malformed JSON body from express.json()
  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed') {
    return AppError.badRequest('Malformed JSON body');
  }

  // The request itself is at fault: an address that can't be decoded ("/x/%E0"), a body that is too
  // large, cut off or in an unknown encoding (Express and its body parser say which with a 4xx).
  if (err instanceof URIError) return AppError.badRequest('Malformed address');
  if (typeof err === 'object' && err !== null && 'type' in err && 'status' in err) {
    if (err.status === 413)
      return new AppError(413, ErrorCode.BAD_REQUEST, 'This is too large to send. Please send less at once.');
    if (typeof err.status === 'number' && err.status >= 400 && err.status < 500)
      return AppError.badRequest('The request could not be read');
  }

  return new AppError(500, ErrorCode.INTERNAL_ERROR, 'Something went wrong');
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const appError = toAppError(err);

  if (appError.statusCode >= 500) {
    (req.log ?? logger).error({ err }, 'Unhandled error');
  }

  const body: ApiFailure = {
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
      requestId: String(req.id ?? ''),
    },
  };
  if (appError.details !== undefined) body.error.details = appError.details;
  if (appError.statusCode >= 500 && !isProduction && err instanceof Error) {
    body.error.details = { cause: err.message };
  }

  res.status(appError.statusCode).json(body);
}

export function notFoundHandler(req: Request, _res: Response) {
  throw AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`);
}
