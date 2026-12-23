import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, nameRefSchema, objectIdSchema, timeSchema } from '../../core/http/schemas.js';
import {
  APPOINTMENT_SCOPES,
  AppointmentSchema,
  bookingFormFields,
  MAX_NOTICE_MINUTES,
} from '../appointments/index.js';
import { ForMemberSchema } from '../family/index.js';
import { CONSULTATION_STATUSES, PARTICIPANTS, REFUND_STATUSES, SIGNAL_TYPES } from './teleconsult.model.js';
import { PAYMENT_STATES } from './teleconsult.policy.js';

// --- Settings -------------------------------------------------------------------------------

export const TeleconsultSettingsSchema = z.object({
  enabled: z.boolean(),
  /** Patients can only pick online slots that start at least this long from now. */
  minNoticeMinutes: z.number().int(),
  paymentHoldMinutes: z.number().int(),
  reminderMinutesBefore: z.number().int(),
  joinOpensMinutesBefore: z.number().int(),
  graceMinutes: z.number().int(),
  fullRefundHoursBefore: z.number().int(),
  lateCancelRefundPercent: z.number().int(),
  missedRefundPercent: z.number().int(),
  rescheduleAfterMissed: z.boolean(),
  /** How many times a patient may move a consultation themselves. */
  maxPatientReschedules: z.number().int(),
});
export type TeleconsultSettingsDto = z.infer<typeof TeleconsultSettingsSchema>;

export const updateTeleconsultSettingsSchema = z
  .object({
    enabled: z.boolean(),
    minNoticeMinutes: z.number().int().min(0).max(MAX_NOTICE_MINUTES),
    paymentHoldMinutes: z.number().int().min(5).max(60),
    reminderMinutesBefore: z
      .number()
      .int()
      .min(5)
      .max(24 * 60),
    joinOpensMinutesBefore: z.number().int().min(0).max(60),
    graceMinutes: z.number().int().min(5).max(60),
    fullRefundHoursBefore: z
      .number()
      .int()
      .min(0)
      .max(7 * 24),
    lateCancelRefundPercent: z.number().int().min(0).max(100),
    missedRefundPercent: z.number().int().min(0).max(100),
    rescheduleAfterMissed: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateTeleconsultSettingsInput = z.infer<typeof updateTeleconsultSettingsSchema>;

// --- Consultations --------------------------------------------------------------------------

export const AttachmentSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  uploadedAt: z.string(),
});

export const RefundSchema = z.object({
  amount: z.number().int(),
  percent: z.number().int(),
  status: z.enum(REFUND_STATUSES),
  reason: z.string(),
  provider: z.enum(['razorpay', 'mock', 'manual']).optional(),
  refundId: z.string().optional(),
  error: z.string().optional(),
  requestedAt: z.string(),
  processedAt: z.string().optional(),
});

/** Who the consultation is for, as the doctor sees them. */
export const ConsultationPatientSchema = z.object({
  name: z.string(),
  /** Set when it's for a family member of the account holder. */
  relation: z.string().optional(),
  accountHolder: z.string(),
  phone: z.string().optional(),
  gender: z.string().optional(),
  dateOfBirth: z.string().optional(),
  bloodGroup: z.string().optional(),
});

export const ConsultationSchema = z.object({
  id: z.string(),
  status: z.enum(CONSULTATION_STATUSES),
  /** The same for the patient and the hospital. */
  paymentState: z.enum(PAYMENT_STATES),
  appointment: AppointmentSchema,
  doctor: nameRefSchema,
  startsAt: z.string(),
  endsAt: z.string(),
  /** awaiting_payment: when the held slot is released if the payment hasn't come in. */
  holdExpiresAt: z.string().optional(),
  /** The same as a countdown, so it is right even when the device's clock is wrong. */
  holdSecondsLeft: z.number().int().optional(),
  symptoms: z.string(),
  concerns: z.string().optional(),
  attachments: z.array(AttachmentSchema),
  /** When the room can be entered (and, before it starts, until when). */
  joinOpensAt: z.string(),
  joinClosesAt: z.string(),
  /** Whether the viewer could press "Join" right now. */
  canJoin: z.boolean(),
  /** Why not, when they can't. */
  joinBlockedReason: z.string().optional(),
  patientJoinedAt: z.string().optional(),
  doctorJoinedAt: z.string().optional(),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  /** Whether the patient may cancel / reschedule now, and how much a cancellation refunds. */
  canCancel: z.boolean(),
  cancelRefundPercent: z.number().int(),
  cancelRefundAmount: z.number().int(),
  canReschedule: z.boolean(),
  /** The next move is free of charge and doesn't count (after the doctor was unavailable). */
  freeReschedule: z.boolean(),
  hasPrescription: z.boolean(),
  unavailableReason: z.string().optional(),
  cancelReason: z.string().optional(),
  cancelledBy: z.enum(['patient', 'staff', 'system']).optional(),
  refund: RefundSchema.optional(),
  /** Staff and the doctor only. */
  patient: ConsultationPatientSchema.optional(),
  doctorNotes: z.string().optional(),
  /** What happened, oldest first. Patients get the booking and payment steps, without notes. */
  events: z
    .array(z.object({ at: z.string(), type: z.string(), by: z.string(), note: z.string().optional() }))
    .optional(),
  createdAt: z.string(),
});
export type ConsultationDto = z.infer<typeof ConsultationSchema>;

export const bookConsultationSchema = z.object({
  ...bookingFormFields,
  doctorId: objectIdSchema,
  date: dateOnlySchema,
  time: timeSchema,
  /** What the patient feels: required, so the doctor can prepare. */
  symptoms: z.string().trim().min(3, 'Describe your symptoms').max(2000),
  /** Anything else the doctor should know (history, current medicines...). */
  concerns: z.string().trim().max(2000).optional(),
  familyMemberId: objectIdSchema.optional(),
  /** The patient's draft whose time ran out: its documents move to this booking and it is discarded. */
  replacesId: objectIdSchema.optional(),
});
export type BookConsultationInput = z.infer<typeof bookConsultationSchema>;

export const myConsultationsQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(APPOINTMENT_SCOPES).default('upcoming'),
});
export type MyConsultationsQuery = z.infer<typeof myConsultationsQuerySchema>;

export const listConsultationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(CONSULTATION_STATUSES).optional(),
  doctorId: objectIdSchema.optional(),
  /** The consultation of one appointment (from the Appointments page). */
  appointmentId: objectIdSchema.optional(),
  /** A hospital-local date. */
  date: dateOnlySchema.optional(),
  /** Consultations whose refund failed (to retry) or must be handed back by hand. */
  refund: z.enum(['failed', 'manual']).optional(),
});
export type ListConsultationsQuery = z.infer<typeof listConsultationsQuerySchema>;

export const cancelConsultationSchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
    /** Staff only: share of the fee to refund (default 100). */
    refundPercent: z.number().int().min(0).max(100).optional(),
  })
  .default({});
export type CancelConsultationInput = z.infer<typeof cancelConsultationSchema>;

export const rescheduleConsultationSchema = z.object({ date: dateOnlySchema, time: timeSchema });
export type RescheduleConsultationInput = z.infer<typeof rescheduleConsultationSchema>;

export const doctorUnavailableSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export type DoctorUnavailableInput = z.infer<typeof doctorUnavailableSchema>;

export const completeConsultationSchema = z
  .object({ notes: z.string().trim().max(4000).optional() })
  .default({});
export type CompleteConsultationInput = z.infer<typeof completeConsultationSchema>;

export const attachmentParamsSchema = z.object({ id: objectIdSchema, attachmentId: objectIdSchema });
export type AttachmentParams = z.infer<typeof attachmentParamsSchema>;

export const FileLinkSchema = z.object({ url: z.string(), expiresAt: z.string() });

// --- Room (WebRTC) --------------------------------------------------------------------------

export const IceServerSchema = z.object({
  urls: z.array(z.string()),
  username: z.string().optional(),
  credential: z.string().optional(),
});

export const SignalSchema = z.object({
  seq: z.number().int(),
  from: z.enum(PARTICIPANTS),
  type: z.enum(SIGNAL_TYPES),
  payload: z.string().optional(),
});

export const RoomStateSchema = z.object({
  consultationId: z.string(),
  status: z.enum(CONSULTATION_STATUSES),
  you: z.enum(PARTICIPANTS),
  patientOnline: z.boolean(),
  doctorOnline: z.boolean(),
  /** The other side is in the room now. */
  peerOnline: z.boolean(),
  startedAt: z.string().optional(),
  /** Signalling messages for you, after the `after` you sent. */
  signals: z.array(SignalSchema),
  /** Pass as `after` next time. */
  lastSeq: z.number().int(),
});
export type RoomStateDto = z.infer<typeof RoomStateSchema>;

export const JoinRoomSchema = RoomStateSchema.extend({
  iceServers: z.array(IceServerSchema),
  /** Poll every this many milliseconds. */
  pollIntervalMs: z.number().int(),
});
export type JoinRoomDto = z.infer<typeof JoinRoomSchema>;

export const joinRoomSchema = z
  .object({
    /** The device check before entering: whether the camera and microphone worked. */
    camera: z.boolean().optional(),
    microphone: z.boolean().optional(),
  })
  .default({});
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;

export const pollRoomSchema = z.object({ after: z.number().int().min(0).default(0) });
export type PollRoomInput = z.infer<typeof pollRoomSchema>;

export const sendSignalSchema = z.object({
  type: z.enum(SIGNAL_TYPES),
  /** SDP or ICE candidate JSON. */
  payload: z.string().max(20_000).optional(),
});
export type SendSignalInput = z.infer<typeof sendSignalSchema>;

// --- Prescriptions --------------------------------------------------------------------------

const medicineSchema = z.object({
  name: z.string().trim().min(1).max(150),
  dosage: z.string().trim().min(1).max(100),
  frequency: z.string().trim().min(1).max(100),
  duration: z.string().trim().min(1).max(100),
  instructions: z.string().trim().max(300).optional(),
});
const testSchema = z.object({
  /** The test in the hospital's catalogue, so the patient can book it. None when it isn't in there. */
  testId: objectIdSchema.optional(),
  name: z.string().trim().min(1).max(150),
  instructions: z.string().trim().max(300).optional(),
});

export const savePrescriptionSchema = z.object({
  diagnosis: z.string().trim().min(2, 'Enter the diagnosis').max(1000),
  complaints: z.string().trim().max(1000).optional(),
  medicines: z.array(medicineSchema).max(30).default([]),
  tests: z.array(testSchema).max(30).default([]),
  advice: z.string().trim().max(2000).optional(),
  followUpDate: dateOnlySchema.optional(),
});
export type SavePrescriptionInput = z.infer<typeof savePrescriptionSchema>;

export const PrescriptionSchema = z.object({
  id: z.string(),
  consultationId: z.string(),
  appointmentId: z.string(),
  doctor: nameRefSchema,
  /** The doctor's branch: where the prescribed tests can be booked. */
  branch: nameRefSchema,
  /** Who it is for, when it is one of the patient's family members. */
  forMember: ForMemberSchema.optional(),
  patientName: z.string(),
  diagnosis: z.string(),
  complaints: z.string().optional(),
  medicines: z.array(medicineSchema),
  tests: z.array(testSchema),
  advice: z.string().optional(),
  followUpDate: z.string().optional(),
  version: z.number().int(),
  issuedAt: z.string(),
  updatedAt: z.string(),
  /** When the consultation took place. */
  consultedAt: z.string(),
});
export type PrescriptionDto = z.infer<typeof PrescriptionSchema>;

/** The doctor's view of earlier consultations of the same person. */
export const PatientHistorySchema = z.object({
  items: z.array(
    z.object({
      consultationId: z.string(),
      date: z.string(),
      doctor: nameRefSchema,
      status: z.enum(CONSULTATION_STATUSES),
      symptoms: z.string(),
      diagnosis: z.string().optional(),
    }),
  ),
});

/** The doctor profile linked to the signed-in staff account (null if none). */
export const MyDoctorSchema = z.object({ doctor: nameRefSchema.nullable() });
