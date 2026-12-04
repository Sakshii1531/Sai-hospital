import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

import { AppError } from '../../core/errors.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { authorize, optionalAuthenticate } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { doctorController } from './doctor.controller.js';
import { createDoctorSchema, listDoctorsQuerySchema, updateDoctorSchema } from './doctor.validators.js';

/** Largest accepted profile photo. */
export const PHOTO_MAX_MB = 2;

/** One image in memory (field "photo"); the service checks its real type before storing it. */
const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_MAX_MB * 1024 * 1024, files: 1 },
}).single('photo');

function uploadPhoto(req: Request, res: Response, next: NextFunction) {
  photoUpload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      next(
        AppError.badRequest(
          err.code === 'LIMIT_FILE_SIZE' ? `The photo is larger than ${PHOTO_MAX_MB} MB` : err.message,
        ),
      );
    } else next(err);
  });
}

export const doctorRouter = Router();

// Public catalogue: anyone may read; every other route below calls authorize().
doctorRouter.use(optionalAuthenticate);
doctorRouter.get('/', validate({ query: listDoctorsQuerySchema }), doctorController.list);
doctorRouter.get('/:id', validate({ params: idParamsSchema }), doctorController.getById);
doctorRouter.post('/', authorize('admin'), validate({ body: createDoctorSchema }), doctorController.create);
doctorRouter.patch(
  '/:id',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateDoctorSchema }),
  doctorController.update,
);
doctorRouter.put(
  '/:id/photo',
  authorize('admin'),
  validate({ params: idParamsSchema }),
  uploadPhoto,
  doctorController.setPhoto,
);
doctorRouter.delete(
  '/:id/photo',
  authorize('admin'),
  validate({ params: idParamsSchema }),
  doctorController.removePhoto,
);
