import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';

import { AppError } from '../errors.js';

/**
 * Middleware that accepts one image in memory (multipart field `field`, at most `maxMb`). The
 * service checks the real file type (from its bytes) before storing it.
 */
export function singleImageUpload(field: string, maxMb: number) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
  }).single(field);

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
