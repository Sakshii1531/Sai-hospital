import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import {
  authenticate,
  authorize,
  requireAnyPermission,
  requirePermission,
} from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { teleconsultController as c } from './teleconsult.controller.js';
import {
  attachmentParamsSchema,
  bookConsultationSchema,
  cancelConsultationSchema,
  completeConsultationSchema,
  doctorUnavailableSchema,
  joinRoomSchema,
  listConsultationsQuerySchema,
  myConsultationsQuerySchema,
  myPrescriptionsQuerySchema,
  pollRoomSchema,
  rescheduleConsultationSchema,
  savePrescriptionSchema,
  sendSignalSchema,
  updateTeleconsultSettingsSchema,
} from './teleconsult.validators.js';

/** One document in memory (field "file"); the service checks its real type before storing it. */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
}).single('file');

function uploadDocument(req: Request, res: Response, next: NextFunction) {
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

/**
 * Mounted at /teleconsult. Patients reach their own consultations; in the admin panel, doctors
 * (teleconsult.conduct, linked to a doctor) their own, and staff (teleconsult.view) all. The
 * service checks who may see and do what on each consultation.
 */
export const teleconsultRouter = Router();

const panelOrPatient = (req: Request, _res: Response, next: NextFunction) => {
  if (req.user?.role === 'patient') return next();
  return requireAnyPermission('teleconsult.view', 'teleconsult.conduct')(req, _res, next);
};
const params = validate({ params: idParamsSchema });

teleconsultRouter.use(authenticate);

teleconsultRouter.get('/settings', c.settings);
teleconsultRouter.patch(
  '/settings',
  requirePermission('settings.manage'),
  validate({ body: updateTeleconsultSettingsSchema }),
  c.updateSettings,
);
teleconsultRouter.get('/me/doctor', requireAnyPermission('teleconsult.view', 'teleconsult.conduct'), c.myDoctor);

teleconsultRouter.get(
  '/prescriptions/mine',
  authorize('patient'),
  validate({ query: myPrescriptionsQuerySchema }),
  c.myPrescriptions,
);

teleconsultRouter.post(
  '/consultations',
  authorize('patient'),
  validate({ body: bookConsultationSchema }),
  c.book,
);
teleconsultRouter.get(
  '/consultations/mine',
  authorize('patient'),
  validate({ query: myConsultationsQuerySchema }),
  c.listMine,
);
teleconsultRouter.get(
  '/consultations',
  requireAnyPermission('teleconsult.view', 'teleconsult.conduct'),
  validate({ query: listConsultationsQuerySchema }),
  c.list,
);
teleconsultRouter.get('/consultations/:id', panelOrPatient, params, c.getById);
teleconsultRouter.get(
  '/consultations/:id/history',
  requireAnyPermission('teleconsult.view', 'teleconsult.conduct'),
  params,
  c.history,
);

teleconsultRouter.post('/consultations/:id/discard', authorize('patient'), params, c.discard);

// Patient documents (previous prescriptions, reports)
teleconsultRouter.post(
  '/consultations/:id/attachments',
  authorize('patient'),
  params,
  uploadDocument,
  c.addAttachment,
);
teleconsultRouter.delete(
  '/consultations/:id/attachments/:attachmentId',
  authorize('patient'),
  validate({ params: attachmentParamsSchema }),
  c.removeAttachment,
);
teleconsultRouter.get(
  '/consultations/:id/attachments/:attachmentId/link',
  panelOrPatient,
  validate({ params: attachmentParamsSchema }),
  c.attachmentLink,
);

// The room: presence and WebRTC signalling, patient and doctor only
const roomAccess = (req: Request, res: Response, next: NextFunction) => {
  if (req.user?.role === 'patient') return next();
  return requirePermission('teleconsult.conduct')(req, res, next);
};
teleconsultRouter.post(
  '/consultations/:id/join',
  roomAccess,
  validate({ params: idParamsSchema, body: joinRoomSchema }),
  c.join,
);
teleconsultRouter.post(
  '/consultations/:id/poll',
  roomAccess,
  validate({ params: idParamsSchema, body: pollRoomSchema }),
  c.poll,
);
teleconsultRouter.post(
  '/consultations/:id/signals',
  roomAccess,
  validate({ params: idParamsSchema, body: sendSignalSchema }),
  c.signal,
);
teleconsultRouter.post('/consultations/:id/leave', roomAccess, params, c.leave);

// Doctor
teleconsultRouter.post(
  '/consultations/:id/complete',
  requirePermission('teleconsult.conduct'),
  validate({ params: idParamsSchema, body: completeConsultationSchema }),
  c.complete,
);
teleconsultRouter.put(
  '/consultations/:id/prescription',
  requirePermission('teleconsult.conduct'),
  validate({ params: idParamsSchema, body: savePrescriptionSchema }),
  c.savePrescription,
);
teleconsultRouter.get('/consultations/:id/prescription', panelOrPatient, params, c.getPrescription);
teleconsultRouter.get('/consultations/:id/prescription.pdf', panelOrPatient, params, c.prescriptionPdf);

// Doctor or staff
teleconsultRouter.post(
  '/consultations/:id/doctor-unavailable',
  requireAnyPermission('teleconsult.manage', 'teleconsult.conduct'),
  validate({ params: idParamsSchema, body: doctorUnavailableSchema }),
  c.doctorUnavailable,
);

// Patient or staff
const patientOrManager = (req: Request, res: Response, next: NextFunction) => {
  if (req.user?.role === 'patient') return next();
  return requirePermission('teleconsult.manage')(req, res, next);
};
teleconsultRouter.post(
  '/consultations/:id/cancel',
  patientOrManager,
  validate({ params: idParamsSchema, body: cancelConsultationSchema }),
  c.cancel,
);
teleconsultRouter.post(
  '/consultations/:id/reschedule',
  patientOrManager,
  validate({ params: idParamsSchema, body: rescheduleConsultationSchema }),
  c.reschedule,
);

// Staff: refunds
teleconsultRouter.post(
  '/consultations/:id/refund/retry',
  requirePermission('teleconsult.manage'),
  params,
  c.retryRefund,
);
teleconsultRouter.post(
  '/consultations/:id/refund/confirm',
  requirePermission('teleconsult.manage'),
  params,
  c.confirmManualRefund,
);
