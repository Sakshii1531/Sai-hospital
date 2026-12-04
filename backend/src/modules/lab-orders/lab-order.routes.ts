import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import { authenticate, authorize } from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { labOrderController } from './lab-order.controller.js';
import {
  cancelLabOrderSchema,
  createLabOrderSchema,
  listLabOrdersQuerySchema,
  myLabOrdersQuerySchema,
  reportParamsSchema,
  updateLabOrderStatusSchema,
} from './lab-order.validators.js';

/** One file in memory (field "file"); the service checks its real type before storing it. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
}).single('file');

function uploadReport(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      next(
        AppError.badRequest(
          err.code === 'LIMIT_FILE_SIZE' ? `The file is larger than ${env.MAX_UPLOAD_MB} MB` : err.message,
        ),
      );
    } else next(err);
  });
}

/** Mounted at /diagnostics/orders. */
export const labOrderRouter = Router();

labOrderRouter.use(authenticate);
labOrderRouter.post(
  '/',
  authorize('patient', 'admin'),
  validate({ body: createLabOrderSchema }),
  labOrderController.create,
);
labOrderRouter.get(
  '/mine',
  authorize('patient'),
  validate({ query: myLabOrdersQuerySchema }),
  labOrderController.listMine,
);
labOrderRouter.get(
  '/',
  authorize('admin'),
  validate({ query: listLabOrdersQuerySchema }),
  labOrderController.list,
);
labOrderRouter.get('/:id', validate({ params: idParamsSchema }), labOrderController.getById);
labOrderRouter.post(
  '/:id/cancel',
  authorize('patient'),
  validate({ params: idParamsSchema, body: cancelLabOrderSchema }),
  labOrderController.cancel,
);
labOrderRouter.patch(
  '/:id/status',
  authorize('admin'),
  validate({ params: idParamsSchema, body: updateLabOrderStatusSchema }),
  labOrderController.updateStatus,
);
labOrderRouter.post(
  '/:id/reports',
  authorize('admin'),
  validate({ params: idParamsSchema }),
  uploadReport,
  labOrderController.addReport,
);
labOrderRouter.delete(
  '/:id/reports/:reportId',
  authorize('admin'),
  validate({ params: reportParamsSchema }),
  labOrderController.removeReport,
);
labOrderRouter.get(
  '/:id/reports/:reportId/link',
  validate({ params: reportParamsSchema }),
  labOrderController.reportLink,
);
