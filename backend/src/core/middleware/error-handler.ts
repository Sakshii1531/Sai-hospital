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
    return AppError.conflict();
  }

  // Malformed JSON body from express.json()
  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed') {
    return AppError.badRequest('Malformed JSON body');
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
