import type { ResponseConfig } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  ActivitySchema,
  assignSchema,
  BookingSchema,
  bookingReportParamsSchema,
  cancelBookingSchema,
  CollectionReportSchema,
  collectSchema,
  createAddressSchema,
  createBookingSchema,
  createTechnicianSchema,
  delaySchema,
  failVisitSchema,
  handoverSchema,
  HomeCollectionSettingsSchema,
  LabSampleSchema,
  listBookingsQuerySchema,
  listRefundsQuerySchema,
  listSamplesQuerySchema,
  listTechniciansQuerySchema,
  manualRefundSchema,
  myBookingsQuerySchema,
  PatientAddressSchema,
  PublicConfigSchema,
  quoteSchema,
  QuoteSchema,
  reasonSchema,
  RefundSchema,
  refundProcessedSchema,
  rejectReportSchema,
  rejectSampleSchema,
  ReportLinkSchema,
  ReportQueueItemSchema,
  rescheduleSchema,
  visitLabSchema,
  sampleStatusSchema,
  ServiceabilitySchema,
  serviceabilityQuerySchema,
  SettingsSavedSchema,
  SlotDaySchema,
  slotsQuerySchema,
  SummarySchema,
  TechnicianOptionSchema,
  TechnicianSchema,
  visitStatusSchema,
  TechnicianUpdatedSchema,
  updateAddressSchema,
  updateSettingsSchema,
  updateTechnicianSchema,
} from './home-collection.validators.js';

type Method = 'get' | 'post' | 'patch' | 'delete';

export function registerHomeCollectionDocs() {
  const r = <T extends z.ZodType>(name: string, schema: T) => registry.register(name, schema);
  const Booking = r('HomeCollectionBooking', BookingSchema);
  const Address = r('PatientAddress', PatientAddressSchema);
  const Technician = r('Technician', TechnicianSchema);
  const Refund = r('HomeCollectionRefund', RefundSchema);
  const LabSample = r('LabSample', LabSampleSchema);
  const Report = r('HomeCollectionReport', CollectionReportSchema);
  const Settings = r('HomeCollectionSettings', HomeCollectionSettingsSchema);
  const tags = ['Home collection'];
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });

  const path = (
    method: Method,
    url: string,
    summary: string,
    response: ResponseConfig,
    request: { params?: z.ZodObject; query?: z.ZodObject; body?: z.ZodType; bodyName?: string } = {},
    isPublic = false,
  ) =>
    registry.registerPath({
      method,
      path: `/home-collection${url}`,
      tags,
      summary,
      ...(!isPublic && { security }),
      request: {
        ...(request.params && { params: request.params }),
        ...(request.query && { query: request.query }),
        ...(request.body && {
          body: json(request.bodyName ? r(request.bodyName, request.body) : request.body),
        }),
      },
      responses: {
        [method === 'delete'
          ? 204
          : method === 'post' && /\/(bookings|addresses|technicians)$/.test(url)
            ? 201
            : 200]: response,
        400: errorResponses[400],
        401: errorResponses[401],
        403: errorResponses[403],
        404: errorResponses[404],
        409: errorResponses[409],
        422: errorResponses[422],
      },
    });
  const id = idParamsSchema;
  const ok = successResponse;

  // Public
  path(
    'get',
    '/config',
    'Charges, payment options and policies shown to patients',
    ok(r('HomeCollectionConfig', PublicConfigSchema)),
    {},
    true,
  );
  path(
    'get',
    '/serviceability',
    'Whether samples are collected at a PIN code',
    ok(r('Serviceability', ServiceabilitySchema)),
    { query: serviceabilityQuerySchema },
    true,
  );

  // Patient
  path('get', '/addresses', 'My saved addresses (patient)', ok(z.array(Address)));
  path('post', '/addresses', 'Save an address (patient)', ok(Address), {
    body: createAddressSchema,
    bodyName: 'CreateAddressRequest',
  });
  path('patch', '/addresses/{id}', 'Edit a saved address (patient)', ok(Address), {
    params: id,
    body: updateAddressSchema,
    bodyName: 'UpdateAddressRequest',
  });
  path(
    'delete',
    '/addresses/{id}',
    'Delete a saved address (patient)',
    { description: 'Deleted' },
    { params: id },
  );
  path('get', '/slots', 'Collection windows of a day with places left', ok(r('SlotDay', SlotDaySchema)), {
    query: slotsQuerySchema as unknown as z.ZodObject,
  });
  path(
    'post',
    '/quote',
    'Price, preparation and eligibility for chosen tests at a PIN code (patient)',
    ok(r('HomeCollectionQuote', QuoteSchema)),
    { body: quoteSchema, bodyName: 'HomeCollectionQuoteRequest' },
  );
  path(
    'post',
    '/bookings',
    'Book a home collection. Send a fresh idempotencyKey per attempt: a repeat returns the same booking.',
    ok(Booking),
    { body: createBookingSchema, bodyName: 'CreateHomeCollectionRequest' },
  );
  path('get', '/bookings/mine', 'My home collection bookings (patient)', paginatedResponse(Booking), {
    query: myBookingsQuerySchema,
  });
  path('get', '/bookings/{id}', 'One booking with its timeline (own / assigned / lab / admin)', ok(Booking), {
    params: id,
  });
  path(
    'post',
    '/bookings/{id}/cancel',
    'Cancel (patient: per policy; admin: with refund amount)',
    ok(Booking),
    { params: id, body: cancelBookingSchema, bodyName: 'CancelHomeCollectionRequest' },
  );
  path('post', '/bookings/{id}/reschedule', 'Move to another date and window', ok(Booking), {
    params: id,
    body: rescheduleSchema,
    bodyName: 'RescheduleHomeCollectionRequest',
  });
  path(
    'post',
    '/bookings/{id}/visit-lab',
    'A missed collection: give the sample at the hospital lab instead (within the lab validity days, no extra test charge)',
    ok(Booking),
    { params: id, body: visitLabSchema, bodyName: 'VisitLabRequest' },
  );
  path(
    'post',
    '/bookings/{id}/pay-on-collection',
    'Switch an unpaid online booking to pay at collection (patient)',
    ok(Booking),
    { params: id },
  );
  path(
    'get',
    '/bookings/{id}/reports/{reportId}/link',
    'A 5-minute report download link',
    ok(r('HomeCollectionReportLink', ReportLinkSchema)),
    { params: bookingReportParamsSchema },
  );

  // Admin
  path('get', '/bookings', 'All bookings with filters (admin)', paginatedResponse(Booking), {
    query: listBookingsQuerySchema,
  });
  path(
    'get',
    '/summary',
    'Counts by status and what needs attention (admin)',
    ok(r('HomeCollectionSummary', SummarySchema)),
  );
  path(
    'get',
    '/bookings/{id}/activity',
    'Full activity history (admin)',
    ok(z.array(r('HomeCollectionActivity', ActivitySchema))),
    { params: id },
  );
  path(
    'get',
    '/bookings/{id}/technicians',
    'Technicians and whether each can take the booking (admin)',
    ok(z.array(r('TechnicianOption', TechnicianOptionSchema))),
    { params: id },
  );
  path('post', '/bookings/{id}/approve', 'Approve a confirmed booking (admin)', ok(Booking), { params: id });
  path('post', '/bookings/{id}/reject', 'Decline a booking; any payment is refunded (admin)', ok(Booking), {
    params: id,
    body: reasonSchema,
    bodyName: 'ReasonRequest',
  });
  path('post', '/bookings/{id}/assign', 'Assign or reassign a technician (admin)', ok(Booking), {
    params: id,
    body: assignSchema,
    bodyName: 'AssignTechnicianRequest',
  });
  path('post', '/bookings/{id}/refunds', 'Refund part of a booking (admin)', ok(Booking), {
    params: id,
    body: manualRefundSchema,
    bodyName: 'ManualRefundRequest',
  });
  path('get', '/settings', 'Home collection settings (admin)', ok(Settings));
  path(
    'patch',
    '/settings',
    'Update settings; bookings on new holidays need a new time (admin)',
    ok(r('HomeCollectionSettingsSaved', SettingsSavedSchema)),
    { body: updateSettingsSchema, bodyName: 'UpdateHomeCollectionSettingsRequest' },
  );
  path('get', '/technicians', 'Technicians (admin)', paginatedResponse(Technician), {
    query: listTechniciansQuerySchema,
  });
  path(
    'post',
    '/technicians',
    'Add a technician (staff record; technicians do not sign in) (admin)',
    ok(Technician),
    { body: createTechnicianSchema, bodyName: 'CreateTechnicianRequest' },
  );
  path('get', '/technicians/{id}', 'One technician (admin)', ok(Technician), { params: id });
  path(
    'patch',
    '/technicians/{id}',
    'Update hours, leave or status; frees visits they can no longer do (admin)',
    ok(r('TechnicianUpdated', TechnicianUpdatedSchema)),
    { params: id, body: updateTechnicianSchema, bodyName: 'UpdateTechnicianRequest' },
  );
  path('get', '/refunds', 'Refunds (admin)', paginatedResponse(Refund), { query: listRefundsQuerySchema });
  path('post', '/refunds/{id}/retry', 'Retry a failed refund (admin)', ok(Refund), { params: id });
  path('post', '/refunds/{id}/processed', 'Mark a refund paid by hand (admin)', ok(Refund), {
    params: id,
    body: refundProcessedSchema,
    bodyName: 'RefundProcessedRequest',
  });

  // Technician
  path(
    'post',
    '/bookings/{id}/visit/status',
    'Technician on the way / reached, as reported to the admin (idempotent per clientEventId) (admin)',
    ok(Booking),
    { params: id, body: visitStatusSchema, bodyName: 'VisitStatusRequest' },
  );
  path(
    'post',
    '/bookings/{id}/visit/delay',
    'Tell the patient the technician is running late (admin)',
    ok(Booking),
    { params: id, body: delaySchema, bodyName: 'VisitDelayRequest' },
  );
  path(
    'post',
    '/bookings/{id}/visit/collect',
    'Record collected samples and cash taken (admin)',
    ok(Booking),
    { params: id, body: collectSchema, bodyName: 'CollectSamplesRequest' },
  );
  path(
    'post',
    '/bookings/{id}/visit/fail',
    'Mark the visit unsuccessful with a reason (admin)',
    ok(Booking),
    { params: id, body: failVisitSchema, bodyName: 'FailVisitRequest' },
  );
  path(
    'post',
    '/bookings/{id}/visit/handover',
    'Samples handed over to the laboratory (admin)',
    ok(Booking),
    { params: id, body: handoverSchema, bodyName: 'HandoverRequest' },
  );

  // Lab
  path('get', '/samples', 'Laboratory sample worklist (admin)', paginatedResponse(LabSample), {
    query: listSamplesQuerySchema,
  });
  path('post', '/samples/{id}/status', 'Received / processing / completed (admin)', ok(LabSample), {
    params: id,
    body: sampleStatusSchema,
    bodyName: 'SampleStatusRequest',
  });
  path(
    'post',
    '/samples/{id}/reject',
    'Reject a sample, optionally asking for a new one (admin)',
    ok(LabSample),
    { params: id, body: rejectSampleSchema, bodyName: 'RejectSampleRequest' },
  );
  registry.registerPath({
    method: 'post',
    path: '/home-collection/bookings/{id}/reports',
    tags,
    summary: 'Upload a report (PDF/JPG/PNG) for some of the booking’s tests (admin)',
    security,
    request: {
      params: id,
      body: {
        content: {
          'multipart/form-data': {
            schema: z.object({ file: z.string().openapi({ format: 'binary' }), testIds: z.string() }),
          },
        },
      },
    },
    responses: { 201: ok(Booking), 400: errorResponses[400], 409: errorResponses[409] },
  });
  path(
    'get',
    '/reports',
    'Uploaded reports waiting to be released (admin)',
    ok(z.array(r('ReportQueueItem', ReportQueueItemSchema))),
  );
  path('post', '/reports/{id}/release', 'Release a report: the patient can then see it (admin)', ok(Report), {
    params: id,
  });
  path('post', '/reports/{id}/reject', 'Reject a report so a corrected one can be uploaded', ok(Report), {
    params: id,
    body: rejectReportSchema,
    bodyName: 'RejectReportRequest',
  });
}
