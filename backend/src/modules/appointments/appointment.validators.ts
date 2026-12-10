import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, nameRefSchema, objectIdSchema, timeSchema } from '../../core/http/schemas.js';
import { ForMemberSchema } from '../family/index.js';
import { APPOINTMENT_STATUSES, PAYMENT_STATUSES } from './appointment.model.js';

export const AppointmentSchema = z.object({
  id: z.string(),
  /** The patient: email ("" if none), and their phone when known. */
  patient: z.object({ id: z.string(), name: z.string(), email: z.string(), phone: z.string().optional() }),
  /** Who the visit is for, when it's one of the patient's family members. */
  forMember: ForMemberSchema.optional(),
  doctor: nameRefSchema,
  branch: nameRefSchema,
  department: nameRefSchema,
  date: z.string(),
  time: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  token: z.number().int(),
  baseFee: z.number().int(),
  discount: z.number().int(),
  fee: z.number().int(),
  freeConsultation: z.boolean(),
  priority: z.boolean(),
  paymentStatus: z.enum(PAYMENT_STATUSES),
  status: z.enum(APPOINTMENT_STATUSES),
  notes: z.string().optional(),
  cancelReason: z.string().optional(),
  rescheduleCount: z.number().int(),
  /** Whether the patient may still move this visit themselves. */
  canReschedule: z.boolean(),
  /** The first slot booked, when the visit was rescheduled. */
  originalStartsAt: z.string().optional(),
  /** When the front desk called the patient in to the doctor. */
  calledAt: z.string().optional(),
  bookedBy: z.enum(['patient', 'admin']),
  createdAt: z.string(),
});
export type AppointmentDto = z.infer<typeof AppointmentSchema>;

export const SlotSchema = z.object({ time: z.string(), startsAt: z.string(), available: z.boolean() });
export const AvailabilitySchema = z.object({
  doctorId: z.string(),
  date: z.string(),
  slotMinutes: z.number().int(),
  fee: z.number().int(),
  slots: z.array(SlotSchema),
});
export type AvailabilityDto = z.infer<typeof AvailabilitySchema>;

export const availabilityQuerySchema = z.object({ doctorId: objectIdSchema, date: dateOnlySchema });
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

export const bookAppointmentSchema = z.object({
  doctorId: objectIdSchema,
  date: dateOnlySchema,
  time: timeSchema,
  notes: z.string().trim().max(500).optional(),
  /** Admins booking at the front desk pass the patient; patients always book for themselves. */
  patientId: objectIdSchema.optional(),
  /** Book for one of the patient's family members instead of the account holder. */
  familyMemberId: objectIdSchema.optional(),
});
export type BookAppointmentInput = z.infer<typeof bookAppointmentSchema>;

export const myAppointmentsQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(['upcoming', 'past']).default('upcoming'),
});
export type MyAppointmentsQuery = z.infer<typeof myAppointmentsQuerySchema>;

export const listAppointmentsQuerySchema = paginationQuerySchema.extend({
  branchId: objectIdSchema.optional(),
  doctorId: objectIdSchema.optional(),
  patientId: objectIdSchema.optional(),
  date: dateOnlySchema.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
});
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;

export const cancelAppointmentSchema = z
  .object({ reason: z.string().trim().max(300).optional() })
  .default({}); // the body is optional
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentSchema>;

export const rescheduleAppointmentSchema = z.object({ date: dateOnlySchema, time: timeSchema });
export type RescheduleAppointmentInput = z.infer<typeof rescheduleAppointmentSchema>;

export const updateAppointmentStatusSchema = z.object({
  /** "booked" undoes a no-show. */
  status: z.enum(['booked', 'checked_in', 'completed', 'cancelled', 'no_show']),
  reason: z.string().trim().max(300).optional(),
});
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusSchema>;

export const QUEUE_PHASES = ['upcoming', 'waiting', 'your_turn', 'done', 'closed'] as const;

/** Where a patient's visit stands in the doctor's queue today. */
export const QueueStatusSchema = z.object({
  appointmentId: z.string(),
  token: z.number().int(),
  date: z.string(),
  /**
   * upcoming: not today yet · waiting: in the queue · your_turn: called in to the doctor ·
   * done: consultation completed · closed: cancelled, no-show or a past day
   */
  phase: z.enum(QUEUE_PHASES),
  checkedIn: z.boolean(),
  /** Token of the patient with the doctor now, if anyone has been called in. */
  nowServingToken: z.number().int().nullable(),
  /** Patients still waiting before this one (null unless waiting today). */
  ahead: z.number().int().nullable(),
  /** Estimated time the patient will be called (null unless waiting today). */
  expectedAt: z.string().nullable(),
  updatedAt: z.string(),
});
export type QueueStatusDto = z.infer<typeof QueueStatusSchema>;

/** The front desk's live queue for one doctor on one day. */
export const QueueBoardSchema = z.object({
  doctor: nameRefSchema,
  date: z.string(),
  slotMinutes: z.number().int(),
  /** The appointment with the doctor now. */
  nowServingId: z.string().nullable(),
  /** Who "Call next" would call: checked-in priority members first, then by time. */
  nextId: z.string().nullable(),
  summary: z.object({
    waiting: z.number().int(),
    arrived: z.number().int(),
    completed: z.number().int(),
    noShow: z.number().int(),
  }),
  /** The day's visits by time, cancelled ones left out. */
  entries: z.array(AppointmentSchema),
});
export type QueueBoardDto = z.infer<typeof QueueBoardSchema>;

export const queueBoardQuerySchema = z.object({
  doctorId: objectIdSchema,
  /** Defaults to today (hospital time). */
  date: dateOnlySchema.optional(),
});
export type QueueBoardQuery = z.infer<typeof queueBoardQuerySchema>;
