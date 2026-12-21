import { z } from 'zod';

import { nameRefSchema, objectIdSchema, personNameSchema, timeSchema } from '../../core/http/schemas.js';
import { mobileSchema } from '../auth/index.js';
import { ForMemberSchema, RELATIONS } from '../family/index.js';
import { COUNTER_METHODS, PAYMENT_METHODS, REFUND_STATUSES } from '../payments/index.js';
import { UserSchema } from '../users/index.js';

const DESK_PAYMENTS = ['unpaid', 'paid', 'nothing_to_pay', 'refunded'] as const;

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
  state: z.enum(['expected', 'waiting', 'with_doctor', 'done', 'missed', 'expired', 'cancelled']),
  fee: z.number().int(),
  payment: z.enum(DESK_PAYMENTS),
  /** A booking of an earlier day that can still be checked in, until this date. */
  validUntil: z.string().optional(),
  canCheckIn: z.boolean(),
  /** Checked in by mistake, and not called in yet. */
  canUndoCheckIn: z.boolean(),
});
export type DeskVisitDto = z.infer<typeof DeskVisitSchema>;

/** Lab tests as the reception sees them: how many and whether to come fasting, not which ones. */
export const DeskLabSchema = z.object({
  id: z.string(),
  orderNo: z.string(),
  tests: z.number().int(),
  /** The longest fasting any of the tests needs, in hours. */
  fastingHours: z.number().optional(),
  date: z.string(),
  /** Their number in today's sample queue. */
  ticketNo: z.number().int().optional(),
  /**
   * expected: not here yet · waiting: checked in, sample to be given · done: sample given ·
   * expired: never came, not even within the validity days · cancelled.
   */
  state: z.enum(['expected', 'waiting', 'done', 'expired', 'cancelled']),
  /** Its day has passed: the last day the patient can still come in. */
  validUntil: z.string().optional(),
  /** When in the day they come: the morning fasting window, or any time in lab hours. */
  collectionWindow: z.enum(['fasting_morning', 'anytime']).optional(),
  total: z.number().int(),
  payment: z.enum(DESK_PAYMENTS),
  canCheckIn: z.boolean(),
  /** Booked for a later day: checked in only when asked for by itself. */
  early: z.boolean(),
  canUndoCheckIn: z.boolean(),
});
export type DeskLabDto = z.infer<typeof DeskLabSchema>;

/**
 * Who comes to the desk: one card for everything in a booking, a doctor visit, lab tests or both.
 * `id` is the combined booking's, or the visit's or lab order's when it stands alone.
 */
export const DeskArrivalSchema = z.object({
  id: z.string(),
  kind: z.enum(['combined', 'visit', 'lab']),
  bookingNo: z.string(),
  name: z.string(),
  phone: z.string().optional(),
  bookedUnder: z.string().optional(),
  /** here: waiting for, or with, the doctor or the lab. One part may still be expected then. */
  state: z.enum(['expected', 'here', 'done', 'missed', 'expired', 'cancelled']),
  /** One part is done, the other still to come. */
  partlyDone: z.boolean(),
  visit: DeskVisitSchema.optional(),
  lab: DeskLabSchema.optional(),
  /** Still to pay for both parts. */
  due: z.number().int(),
  /** Cash to hand back, for something cancelled after it was paid at the hospital. */
  refundDue: z.number().int(),
  /** Whether "Check in" has anything to do today. */
  canCheckIn: z.boolean(),
});
export type DeskArrivalDto = z.infer<typeof DeskArrivalSchema>;

const DeskPaidSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  at: z.string(),
  invoiceNo: z.string(),
  takenBy: z.string().optional(),
  /** One payment for the visit and lab tests together. */
  together: z.boolean(),
});
export type DeskPaidDto = z.infer<typeof DeskPaidSchema>;

/** The doctor visit in full. The reason for it, prescription, follow-up and cancel reason stay out. */
const DeskVisitDetailsSchema = z.object({
  endsAt: z.string(),
  baseFee: z.number().int(),
  discount: z.number().int(),
  /** How the fee was paid, once it is. */
  paid: DeskPaidSchema.optional(),
  bookedBy: z.enum(['patient', 'admin']),
  createdAt: z.string(),
  rescheduleCount: z.number().int(),
  originalStartsAt: z.string().optional(),
  missedSlotAt: z.string().optional(),
  calledAt: z.string().optional(),
  completedAt: z.string().optional(),
});
const DeskLabDetailsSchema = z.object({
  subtotal: z.number().int(),
  discount: z.number().int(),
  paid: DeskPaidSchema.optional(),
  bookedBy: z.enum(['patient', 'admin']),
  createdAt: z.string(),
  checkedInAt: z.string().optional(),
  sampleCollectedAt: z.string().optional(),
});

/** One arrival in full, as far as the reception goes: who it is, the booking and the money. */
export const DeskArrivalDetailsSchema = DeskArrivalSchema.extend({
  branch: nameRefSchema,
  email: z.string().optional(),
  /** Of the person being seen, to tell them apart from a namesake. */
  dateOfBirth: z.string().optional(),
  gender: UserSchema.shape.gender,
  /** Set with bookedUnder: what the patient is to the account holder. */
  relation: z.enum(RELATIONS).optional(),
  visitDetails: DeskVisitDetailsSchema.optional(),
  labDetails: DeskLabDetailsSchema.optional(),
  refunds: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      amount: z.number().int(),
      status: z.enum(REFUND_STATUSES),
      method: z.enum(PAYMENT_METHODS),
      createdAt: z.string(),
    }),
  ),
});
export type DeskArrivalDetailsDto = z.infer<typeof DeskArrivalDetailsSchema>;

export const DeskTodaySchema = z.object({
  branch: nameRefSchema,
  date: z.string(),
  /** The whole day, whatever is searched for. */
  summary: z.object({
    total: z.number().int(),
    expected: z.number().int(),
    /** Waiting for a doctor. */
    waiting: z.number().int(),
    /** Waiting to give a sample. */
    atLab: z.number().int(),
    withDoctor: z.number().int(),
    done: z.number().int(),
    unpaid: z.number().int(),
  }),
  /** Today's, and earlier bookings with one part done and the other still to come; or what was searched for. */
  arrivals: z.array(DeskArrivalSchema),
});
export type DeskTodayDto = z.infer<typeof DeskTodaySchema>;

/** A branch the account may work the desk of, with how many are booked there today. */
export const DeskBranchSchema = nameRefSchema.extend({
  /** Bookings on today's list, cancelled ones left out (the desk's "Today" figure). */
  today: z.number().int(),
});
export type DeskBranchDto = z.infer<typeof DeskBranchSchema>;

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

export const DESK_PARTS = ['visit', 'lab'] as const;
export type DeskPart = (typeof DESK_PARTS)[number];
const parts = z
  .array(z.enum(DESK_PARTS))
  .min(1)
  .max(2)
  .refine((list) => new Set(list).size === list.length, 'Each part once')
  .optional();

/** Left out: everything that can be done now. One part: the patient came for only that one first. */
export const deskPartsSchema = z.object({ parts }).default({});
export type DeskPartsInput = z.infer<typeof deskPartsSchema>;

export const deskInvoiceQuerySchema = deskQuerySchema.extend({ part: z.enum(DESK_PARTS).optional() });

export const deskPaymentSchema = z.object({ method: z.enum(COUNTER_METHODS), parts });
export type DeskPaymentInput = z.infer<typeof deskPaymentSchema>;
