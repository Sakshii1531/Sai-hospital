import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';

import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { idParamsSchema } from '../../core/http/schemas.js';
import {
  authenticate,
  authorize,
  optionalAuthenticate,
  patientOr,
  requirePermission,
} from '../../core/middleware/authenticate.js';
import { validate } from '../../core/middleware/validate.js';
import { homeCollectionController as c } from './home-collection.controller.js';
import {
  assignSchema,
  bookingReportParamsSchema,
  cancelBookingSchema,
  collectSchema,
  createAddressSchema,
  createBookingSchema,
  createTechnicianSchema,
  delaySchema,
  failVisitSchema,
  handoverSchema,
  listBookingsQuerySchema,
  listRefundsQuerySchema,
  listSamplesQuerySchema,
  listTechniciansQuerySchema,
  manualRefundSchema,
  myBookingsQuerySchema,
  quoteSchema,
  reasonSchema,
  refundProcessedSchema,
  rejectReportSchema,
  rejectSampleSchema,
  rescheduleSchema,
  visitLabSchema,
  sampleStatusSchema,
  serviceabilityQuerySchema,
  slotsQuerySchema,
  visitStatusSchema,
  updateAddressSchema,
  updateSettingsSchema,
  updateTechnicianSchema,
  uploadReportFieldsSchema,
} from './home-collection.validators.js';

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

const params = validate({ params: idParamsSchema });
const view = requirePermission('home_collection.view');
const manage = requirePermission('home_collection.manage');
const patient = authorize('patient');

/**
 * Mounted at /home-collection. Two kinds of user only: patients book and follow their
 * collections; admins run everything else (assignment, the visit, the lab, reports, refunds).
 */
export const homeCollectionRouter = Router();

// Public: the website shows charges and lets visitors check their PIN code before signing up.
homeCollectionRouter.get('/config', c.config);
homeCollectionRouter.get('/serviceability', validate({ query: serviceabilityQuerySchema }), c.serviceability);

// Public too: visitors pick a time before they sign in. Free and full times only.
homeCollectionRouter.get('/slots', optionalAuthenticate, validate({ query: slotsQuerySchema }), c.slots);

homeCollectionRouter.use(authenticate);

// ── Patients ─────────────────────────────────────────────────────────────────
homeCollectionRouter.get('/addresses', patient, c.listAddresses);
homeCollectionRouter.post('/addresses', patient, validate({ body: createAddressSchema }), c.createAddress);
homeCollectionRouter.patch(
  '/addresses/:id',
  patient,
  validate({ params: idParamsSchema, body: updateAddressSchema }),
  c.updateAddress,
);
homeCollectionRouter.delete('/addresses/:id', patient, params, c.removeAddress);
homeCollectionRouter.post('/quote', patient, validate({ body: quoteSchema }), c.quote);
homeCollectionRouter.post('/bookings', patient, validate({ body: createBookingSchema }), c.create);
homeCollectionRouter.get('/bookings/mine', patient, validate({ query: myBookingsQuerySchema }), c.listMine);

// ── Admin: bookings, technicians, settings, refunds ──────────────────────────
homeCollectionRouter.get('/bookings', view, validate({ query: listBookingsQuerySchema }), c.list);
homeCollectionRouter.get('/summary', view, c.summary);
homeCollectionRouter.get('/settings', view, c.getSettings);
homeCollectionRouter.patch('/settings', manage, validate({ body: updateSettingsSchema }), c.updateSettings);
homeCollectionRouter.get(
  '/technicians',
  view,
  validate({ query: listTechniciansQuerySchema }),
  c.listTechnicians,
);
homeCollectionRouter.post(
  '/technicians',
  manage,
  validate({ body: createTechnicianSchema }),
  c.createTechnician,
);
homeCollectionRouter.get('/technicians/:id', view, params, c.getTechnician);
homeCollectionRouter.patch(
  '/technicians/:id',
  manage,
  validate({ params: idParamsSchema, body: updateTechnicianSchema }),
  c.updateTechnician,
);
homeCollectionRouter.get('/refunds', view, validate({ query: listRefundsQuerySchema }), c.listRefunds);
homeCollectionRouter.post('/refunds/:id/retry', manage, params, c.retryRefund);
homeCollectionRouter.post(
  '/refunds/:id/processed',
  manage,
  validate({ params: idParamsSchema, body: refundProcessedSchema }),
  c.refundProcessed,
);
homeCollectionRouter.get('/bookings/:id/activity', view, params, c.activity);
homeCollectionRouter.get('/bookings/:id/technicians', view, params, c.technicianOptions);
homeCollectionRouter.post('/bookings/:id/approve', manage, params, c.approve);
homeCollectionRouter.post(
  '/bookings/:id/reject',
  manage,
  validate({ params: idParamsSchema, body: reasonSchema }),
  c.reject,
);
homeCollectionRouter.post(
  '/bookings/:id/assign',
  manage,
  validate({ params: idParamsSchema, body: assignSchema }),
  c.assign,
);
homeCollectionRouter.post(
  '/bookings/:id/refunds',
  manage,
  validate({ params: idParamsSchema, body: manualRefundSchema }),
  c.manualRefund,
);

// ── Admin: the visit, as the assigned technician reports it ──────────────────
const visitAction = (
  path: string,
  body: Parameters<typeof validate>[0]['body'],
  handler: typeof c.visitStatus,
) =>
  homeCollectionRouter.post(
    `/bookings/:id/visit/${path}`,
    manage,
    validate({ params: idParamsSchema, body }),
    handler,
  );
visitAction('status', visitStatusSchema, c.visitStatus);
visitAction('delay', delaySchema, c.visitDelay);
visitAction('collect', collectSchema, c.visitCollect);
visitAction('fail', failVisitSchema, c.visitFail);
visitAction('handover', handoverSchema, c.visitHandover);

// ── Admin: laboratory — samples and reports ──────────────────────────────────
homeCollectionRouter.get('/samples', view, validate({ query: listSamplesQuerySchema }), c.labSamples);
homeCollectionRouter.post(
  '/samples/:id/status',
  manage,
  validate({ params: idParamsSchema, body: sampleStatusSchema }),
  c.labSampleStatus,
);
homeCollectionRouter.post(
  '/samples/:id/reject',
  manage,
  validate({ params: idParamsSchema, body: rejectSampleSchema }),
  c.labRejectSample,
);
homeCollectionRouter.post(
  '/bookings/:id/reports',
  manage,
  params,
  uploadReport,
  validate({ body: uploadReportFieldsSchema }),
  c.labUploadReport,
);
homeCollectionRouter.get('/reports', view, c.labReportQueue);
homeCollectionRouter.post('/reports/:id/release', manage, params, c.labReleaseReport);
homeCollectionRouter.post(
  '/reports/:id/reject',
  manage,
  validate({ params: idParamsSchema, body: rejectReportSchema }),
  c.labRejectReport,
);

// ── Both: one booking (patients only their own) ─────────────────────────────
homeCollectionRouter.get('/bookings/:id', params, patientOr('home_collection.view'), c.getById);
homeCollectionRouter.post(
  '/bookings/:id/cancel',
  patientOr('home_collection.manage'),
  validate({ params: idParamsSchema, body: cancelBookingSchema }),
  c.cancel,
);
homeCollectionRouter.post(
  '/bookings/:id/reschedule',
  patientOr('home_collection.manage'),
  validate({ params: idParamsSchema, body: rescheduleSchema }),
  c.reschedule,
);
// A missed collection: the sample at the hospital lab instead, within the lab validity days.
homeCollectionRouter.post(
  '/bookings/:id/visit-lab',
  patientOr('home_collection.manage'),
  validate({ params: idParamsSchema, body: visitLabSchema }),
  c.visitLab,
);
homeCollectionRouter.post('/bookings/:id/pay-on-collection', patient, params, c.payOnCollection);
homeCollectionRouter.get(
  '/bookings/:id/reports/:reportId/link',
  patientOr('home_collection.view'),
  validate({ params: bookingReportParamsSchema }),
  c.reportLink,
);
