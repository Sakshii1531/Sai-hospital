import { z } from 'zod';

import { nameRefSchema, objectIdSchema, personNameSchema, timeSchema } from '../../core/http/schemas.js';
import { mobileSchema } from '../auth/index.js';
import { ForMemberSchema, RELATIONS } from '../family/index.js';
import { COUNTER_METHODS } from '../payments/index.js';

/**
 * What the reception sees of a visit. Deliberately not the appointment itself: nothing the patient
 * told the doctor, or the doctor wrote (reason for the visit, prescription, follow-up), is in here.
 */
export const DeskVisitSchema = z.object({
  id: z.string(),
  bookingNo: z.string(),
  /** The person being seen. */
  name: z.string(),
  phone: z.string().optional(),
  /** Set when the visit is for a family member: whose account it is booked under. */
  bookedUnder: z.string().optional(),
  doctor: nameRefSchema,
  department: nameRefSchema,
  date: z.string(),
  time: z.string(),
  startsAt: z.string(),
  token: z.number().int(),
  priority: z.boolean(),
  /** expected: booked, not here yet · waiting: checked in · with_doctor · done · missed · cancelled. */
  state: z.enum(['expected', 'waiting', 'with_doctor', 'done', 'missed', 'cancelled']),
  fee: z.number().int(),
  payment: z.enum(['unpaid', 'paid', 'nothing_to_pay', 'refunded']),
  /** A booking of an earlier day that can still be checked in, until this date. */
  validUntil: z.string().optional(),
  canCheckIn: z.boolean(),
  /** Checked in by mistake, and not called in yet. */
  canUndoCheckIn: z.boolean(),
});
export type DeskVisitDto = z.infer<typeof DeskVisitSchema>;

export const DeskTodaySchema = z.object({
  branch: nameRefSchema,
  date: z.string(),
  /** The whole day, whatever is searched for. */
  summary: z.object({
    total: z.number().int(),
    expected: z.number().int(),
    waiting: z.number().int(),
    withDoctor: z.number().int(),
    done: z.number().int(),
    unpaid: z.number().int(),
  }),
  visits: z.array(DeskVisitSchema),
});
export type DeskTodayDto = z.infer<typeof DeskTodaySchema>;

/** Only accounts that see every branch anyway (administrators) may say which one. */
export const deskQuerySchema = z.object({ branchId: objectIdSchema.optional() });
export const deskTodayQuerySchema = deskQuerySchema.extend({
  /** Name, phone or booking ID. */
  search: z.string().trim().min(1).max(100).optional(),
});

export const deskPatientQuerySchema = deskQuerySchema.extend({ mobile: mobileSchema });
/** Found by their full mobile number only: the desk can't browse the hospital's patients. */
export const DeskPatientSchema = z.object({
  patient: z.object({ id: z.string(), name: z.string(), family: z.array(ForMemberSchema) }).nullable(),
});
export type DeskPatientDto = z.infer<typeof DeskPatientSchema>;

/** A doctor seeing patients at the branch today. */
export const DeskDoctorSchema = z.object({
  id: z.string(),
  name: z.string(),
  department: nameRefSchema,
  fee: z.number().int(),
  /** Checked in and not called in yet. */
  waiting: z.number().int(),
  /** The token with the doctor now. */
  nowServing: z.number().int().nullable(),
  /** Free times left today. */
  freeTimes: z.array(z.string()),
});
export type DeskDoctorDto = z.infer<typeof DeskDoctorSchema>;

export const deskQuoteQuerySchema = deskQuerySchema.extend({
  doctorId: objectIdSchema,
  patientId: objectIdSchema.optional(),
  familyMemberId: objectIdSchema.optional(),
});
export type DeskQuoteQuery = z.infer<typeof deskQuoteQuerySchema>;
export const DeskQuoteSchema = z.object({ baseFee: z.number().int(), fee: z.number().int() });

export const walkInSchema = z.object({
  mobile: mobileSchema,
  /** The account holder's name: needed only when the mobile is new. */
  name: personNameSchema.optional(),
  /** Who the visit is for, when not the account holder: one of their family, or someone new. */
  familyMemberId: objectIdSchema.optional(),
  newFamilyMember: z.object({ name: personNameSchema, relation: z.enum(RELATIONS) }).optional(),
  doctorId: objectIdSchema,
  /** A free time today. Left out: no time is free (or wanted), they join the end of the queue. */
  time: timeSchema.optional(),
  /** Money taken now. Left out: to be paid later. */
  paymentMethod: z.enum(COUNTER_METHODS).optional(),
});
export type WalkInInput = z.infer<typeof walkInSchema>;

export const deskPaymentSchema = z.object({ method: z.enum(COUNTER_METHODS) });
export type DeskPaymentInput = z.infer<typeof deskPaymentSchema>;
