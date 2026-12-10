import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

import { AppError } from '../../core/errors.js';

import { authenticate, requirePermission } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { settingsController } from './settings.controller.js';
import { updateSettingsSchema } from './settings.validators.js';

/** Largest accepted home banner picture (cut-out PNGs can be large). */
export const HERO_IMAGE_MAX_MB = 5;

/** One image in memory (field "image"); the service checks its real type before storing it. */
const heroUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: HERO_IMAGE_MAX_MB * 1024 * 1024, files: 1 },
}).single('image');

function uploadHeroImage(req: Request, res: Response, next: NextFunction) {
  heroUpload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      next(
        AppError.badRequest(
          err.code === 'LIMIT_FILE_SIZE' ? `The image is larger than ${HERO_IMAGE_MAX_MB} MB` : err.message,
        ),
      );
    } else next(err);
  });
}

export const settingsRouter = Router();

// Public: the website shows the support and emergency contacts.
settingsRouter.get('/', settingsController.get);
settingsRouter.patch(
  '/',
  authenticate,
  requirePermission('settings.manage'),
  validate({ body: updateSettingsSchema }),
  settingsController.update,
);
settingsRouter.put(
  '/hero-image',
  authenticate,
  requirePermission('content.manage'),
  uploadHeroImage,
  settingsController.setHeroImage,
);
settingsRouter.delete('/hero-image', authenticate, requirePermission('content.manage'), settingsController.removeHeroImage);
settingsRouter.put(
  '/faq-image',
  authenticate,
  requirePermission('content.manage'),
  uploadHeroImage,
  settingsController.setFaqImage,
);
settingsRouter.delete('/faq-image', authenticate, requirePermission('content.manage'), settingsController.removeFaqImage);
