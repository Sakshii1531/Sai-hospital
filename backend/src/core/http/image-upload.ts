import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';

import { AppError } from '../errors.js';

/**
 * Middleware that accepts one image in memory (multipart field `field`, at most `maxMb`). The
 * service checks the real file type (from its bytes) before storing it.
 */
export function singleImageUpload(field: string, maxMb: number) {
  return withUploadErrors(inMemory(maxMb, 1).single(field), maxMb);
}

/** The same for several images, each in its own multipart field: they arrive in `req.files`. */
export function imageFieldsUpload(fields: readonly string[], maxMb: number) {
  const upload = inMemory(maxMb, fields.length).fields(fields.map((name) => ({ name, maxCount: 1 })));
  return withUploadErrors(upload, maxMb);
}

const inMemory = (maxMb: number, files: number) =>
  multer({ storage: multer.memoryStorage(), limits: { fileSize: maxMb * 1024 * 1024, files } });

/** Turns multer's errors (too large, unexpected field) into a 400 with a readable message. */
function withUploadErrors(upload: RequestHandler, maxMb: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    upload(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        next(
          AppError.badRequest(
            err.code === 'LIMIT_FILE_SIZE' ? `The photo is larger than ${maxMb} MB` : err.message,
          ),
        );
      } else next(err);
    });
  };
}
