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
  attachmentParamsSchema,
  bookConsultationSchema,
  cancelConsultationSchema,
  completeConsultationSchema,
  ConsultationSchema,
  doctorUnavailableSchema,
  FileLinkSchema,
  JoinRoomSchema,
  joinRoomSchema,
  listConsultationsQuerySchema,
  MyDoctorSchema,
  myConsultationsQuerySchema,
  myPrescriptionsQuerySchema,
  PatientHistorySchema,
  pollRoomSchema,
  PrescriptionSchema,
  rescheduleConsultationSchema,
  RoomStateSchema,
  savePrescriptionSchema,
  sendSignalSchema,
  TeleconsultSettingsSchema,
  updateTeleconsultSettingsSchema,
} from './teleconsult.validators.js';

export function registerTeleconsultDocs() {
  const Consultation = registry.register('Consultation', ConsultationSchema);
  const Prescription = registry.register('Prescription', PrescriptionSchema);
  const Settings = registry.register('TeleconsultSettings', TeleconsultSettingsSchema);
  const RoomState = registry.register('RoomState', RoomStateSchema);
  const JoinRoom = registry.register('JoinRoom', JoinRoomSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Video consultations'];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const base = '/teleconsult/consultations';
  const one = `${base}/{id}`;
  const errors = { 400: errorResponses[400], 403: errorResponses[403], 404: errorResponses[404], 409: errorResponses[409] };

  const path = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    url: string,
    summary: string,
    request: Record<string, unknown>,
    ok: ReturnType<typeof successResponse>,
    status = 200,
  ) => registry.registerPath({ method, path: url, tags, summary, security, request, responses: { [status]: ok, ...errors } });

  path('get', '/teleconsult/settings', 'Video consultation policies (refunds, timings)', {}, successResponse(Settings));
  path(
    'patch',
    '/teleconsult/settings',
    'Change the video consultation policies (admin)',
    { body: json(registry.register('UpdateTeleconsultSettingsRequest', updateTeleconsultSettingsSchema)) },
    successResponse(Settings),
  );
  path(
    'get',
    '/teleconsult/me/doctor',
    'The doctor the signed-in staff account runs consultations as (admin panel)',
    {},
    successResponse(MyDoctorSchema),
  );
  path(
    'get',
    '/teleconsult/prescriptions/mine',
    "The patient's prescriptions, newest first (medical history)",
    { query: myPrescriptionsQuerySchema },
    paginatedResponse(Prescription),
  );
  path(
    'post',
    base,
    'Book a video consultation: holds the slot while the patient pays (patient)',
    { body: json(registry.register('BookConsultationRequest', bookConsultationSchema)) },
    successResponse(Consultation),
    201,
  );
  path(
    'get',
    `${base}/mine`,
    "The patient's video consultations",
    { query: myConsultationsQuerySchema },
    paginatedResponse(Consultation),
  );
  path(
    'get',
    base,
    'Video consultations: all (teleconsult.view) or the linked doctor\'s own (teleconsult.conduct)',
    { query: listConsultationsQuerySchema },
    paginatedResponse(Consultation),
  );
  path('get', one, 'One video consultation', { params: idParamsSchema }, successResponse(Consultation));
  path(
    'post',
    `${one}/discard`,
    'Put away an unpaid booking whose time ran out (patient)',
    { params: idParamsSchema },
    successResponse(z.object({ discarded: z.boolean() })),
  );
  path(
    'get',
    `${one}/history`,
    "The same patient's earlier consultations (doctor / staff)",
    { params: idParamsSchema },
    successResponse(PatientHistorySchema),
  );
  registry.registerPath({
    method: 'post',
    path: `${one}/attachments`,
    tags,
    summary: 'Upload a previous prescription or report: PDF, JPG or PNG (patient)',
    security,
    request: {
      params: idParamsSchema,
      body: {
        content: {
          'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }) }) },
        },
      },
    },
    responses: { 201: successResponse(Consultation), ...errors },
  });
  path(
    'delete',
    `${one}/attachments/{attachmentId}`,
    'Remove an uploaded document (patient)',
    { params: attachmentParamsSchema },
    successResponse(Consultation),
  );
  path(
    'get',
    `${one}/attachments/{attachmentId}/link`,
    'A short-lived download link for an uploaded document',
    { params: attachmentParamsSchema },
    successResponse(registry.register('ConsultationFileLink', FileLinkSchema)),
  );
  path(
    'post',
    `${one}/join`,
    'Enter the consultation room after the device check (patient / doctor)',
    { params: idParamsSchema, body: json(registry.register('JoinRoomRequest', joinRoomSchema)) },
    successResponse(JoinRoom),
  );
  path(
    'post',
    `${one}/poll`,
    'Presence heartbeat and new signalling messages (patient / doctor)',
    { params: idParamsSchema, body: json(registry.register('PollRoomRequest', pollRoomSchema)) },
    successResponse(RoomState),
  );
  path(
    'post',
    `${one}/signals`,
    'Send a WebRTC signalling message to the other side',
    { params: idParamsSchema, body: json(registry.register('SendSignalRequest', sendSignalSchema)) },
    successResponse(z.object({ seq: z.number().int() })),
    201,
  );
  path(
    'post',
    `${one}/leave`,
    'Leave the room (can be rejoined)',
    { params: idParamsSchema },
    successResponse(z.object({ left: z.boolean() })),
  );
  path(
    'post',
    `${one}/complete`,
    'Mark the consultation completed (doctor)',
    { params: idParamsSchema, body: json(registry.register('CompleteConsultationRequest', completeConsultationSchema)) },
    successResponse(Consultation),
  );
  path(
    'put',
    `${one}/prescription`,
    'Write or amend the digital prescription (doctor)',
    { params: idParamsSchema, body: json(registry.register('SavePrescriptionRequest', savePrescriptionSchema)) },
    successResponse(Prescription),
  );
  path('get', `${one}/prescription`, 'The prescription', { params: idParamsSchema }, successResponse(Prescription));
  registry.registerPath({
    method: 'get',
    path: `${one}/prescription.pdf`,
    tags,
    summary: 'The prescription as a PDF',
    security,
    request: { params: idParamsSchema },
    responses: {
      200: {
        description: 'The prescription as a PDF file',
        content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
      },
      404: errorResponses[404],
    },
  });
  path(
    'post',
    `${one}/doctor-unavailable`,
    'The doctor cannot take it: the patient may reschedule free or cancel for a full refund',
    { params: idParamsSchema, body: json(registry.register('DoctorUnavailableRequest', doctorUnavailableSchema)) },
    successResponse(Consultation),
  );
  path(
    'post',
    `${one}/cancel`,
    'Cancel (patient: refund per policy; staff: chosen share, default full)',
    { params: idParamsSchema, body: json(registry.register('CancelConsultationRequest', cancelConsultationSchema)) },
    successResponse(Consultation),
  );
  path(
    'post',
    `${one}/reschedule`,
    'Move to another slot with the same doctor',
    {
      params: idParamsSchema,
      body: json(registry.register('RescheduleConsultationRequest', rescheduleConsultationSchema)),
    },
    successResponse(Consultation),
  );
  path('post', `${one}/refund/retry`, 'Send a failed refund again (staff)', { params: idParamsSchema }, successResponse(Consultation));
  path(
    'post',
    `${one}/refund/confirm`,
    'Confirm a counter refund was handed back (staff)',
    { params: idParamsSchema },
    successResponse(Consultation),
  );
}
