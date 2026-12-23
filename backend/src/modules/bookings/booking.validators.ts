import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { dateOnlySchema, nameRefSchema, objectIdSchema, timeSchema } from '../../core/http/schemas.js';
import { AppointmentSchema, bookingFormFields } from '../appointments/index.js';
import { ForMemberSchema } from '../family/index.js';
import {
  BOOKING_PAYMENT_STATUSES as HOME_COLLECTION_PAYMENT_STATUSES,
  BOOKING_STATUSES as HOME_COLLECTION_STATUSES,
} from '../home-collection/booking.model.js';
import { HOME_VISIT_PAYMENT_STATUSES, HOME_VISIT_STATUSES } from '../home-visits/home-visit.model.js';
import { createLabOrderSchema, LabOrderSchema } from '../lab-orders/index.js';
import { PAYMENT_METHODS, PaymentRefundSchema } from '../payments/index.js';
import { BOOKING_STATUSES } from './booking.status.js';

const given = (...values: unknown[]) => values.filter((v) => v !== undefined).length;

/**
 * Either part may exist already (booked a moment ago, not yet grouped) or be booked now. The doctor
 * part is an appointment: at the hospital, a video consultation or the one of a home visit (those
 * two are booked on their own first). The tests are a lab order or a home collection (booked first).
 * A visit at the hospital and tests at its lab are at one branch.
 */
export const createBookingSchema = z
  .object({
    /**
     * From the booking form: the patient's details, the membership checked once for both parts
     * (each applies its own benefit), and the unfinished booking (lead) it completes.
     */
    ...bookingFormFields,
    appointmentId: objectIdSchema.optional(),
    appointment: z
      .object({
        doctorId: objectIdSchema,
        date: dateOnlySchema,
        time: timeSchema,
        notes: z.string().trim().max(500).optional(),
      })
      .optional(),
    labOrderId: objectIdSchema.optional(),
    /** Tests collected at home, booked a moment ago. */
    homeCollectionId: objectIdSchema.optional(),
    lab: createLabOrderSchema
      .pick({ testIds: true, date: true, collectionWindow: true, notes: true })
      .optional(),
    /** For one of the patient's family members: both parts are for the same person. */
    familyMemberId: objectIdSchema.optional(),
    /** The branch the patient chose, to be told when a part is at another one. */
    branchId: objectIdSchema.optional(),
  })
  .refine((b) => given(b.appointmentId, b.appointment) === 1, {
    message: 'Choose a doctor and time, or an appointment you already have',
    path: ['appointment'],
  })
  .refine((b) => given(b.labOrderId, b.lab, b.homeCollectionId) === 1, {
    message: 'Choose lab tests, or a lab order or home collection you already have',
    path: ['lab'],
  });
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

/** Whether the patient may cancel this part now, and what they would get back. */
const CancelSchema = z.object({
  allowed: z.boolean(),
  refund: z.number().int(),
  /** Why not, when it isn't allowed. */
  reason: z.string().optional(),
});
export type CancelDto = z.infer<typeof CancelSchema>;

/** Where each part takes place. */
export const DOCTOR_AT = ['hospital', 'video', 'home'] as const;
export const TESTS_AT = ['lab', 'home'] as const;

/** A doctor's home visit, as much as the booking shows: the rest is on its own page. */
const HomeVisitPartSchema = z.object({
  id: z.string(),
  visitNo: z.string(),
  status: z.enum(HOME_VISIT_STATUSES),
  date: z.string(),
  time: z.string(),
  /** Consultation and home-visit fee, after any membership discount. */
  total: z.number().int(),
  paymentStatus: z.enum(HOME_VISIT_PAYMENT_STATUSES),
  holdExpiresAt: z.string().optional(),
});

/** Tests collected at home, as much as the booking shows: the rest is on its own page. */
const HomeCollectionPartSchema = z.object({
  id: z.string(),
  bookingNo: z.string(),
  status: z.enum(HOME_COLLECTION_STATUSES),
  date: z.string(),
  slotStart: z.string(),
  slotEnd: z.string(),
  tests: z.array(z.object({ id: z.string(), name: z.string() })),
  address: z.string(),
  /** After any membership discount, with the collection charge. */
  total: z.number().int(),
  paymentStatus: z.enum(HOME_COLLECTION_PAYMENT_STATUSES),
  holdExpiresAt: z.string().optional(),
});

export const BookingSchema = z.object({
  id: z.string(),
  bookingNo: z.string(),
  /**
   * hospital: a visit at the branch (with tests at its lab: one arrival at the reception) · video:
   * a video consultation · home: a doctor's home visit.
   */
  doctorAt: z.enum(DOCTOR_AT),
  /** lab: at the hospital lab (labOrder) · home: collected at home (homeCollection). */
  testsAt: z.enum(TESTS_AT),
  /**
   * upcoming · in_progress: at the hospital, or waiting for reports · partly_done: one part is
   * finished, the other is not · partly_cancelled: one part cancelled, the other still to come ·
   * completed · cancelled: both parts cancelled or never attended.
   */
  status: z.enum(BOOKING_STATUSES),
  branch: nameRefSchema,
  forMember: ForMemberSchema.optional(),
  appointment: AppointmentSchema,
  /** A video consultation: its own page, where it is joined, moved or cancelled. */
  consultationId: z.string().optional(),
  /** A home visit: moved or cancelled from its own page. */
  homeVisit: HomeVisitPartSchema.optional(),
  labOrder: LabOrderSchema.optional(),
  /** Moved or cancelled from its own page. */
  homeCollection: HomeCollectionPartSchema.optional(),
  /** Here, for a visit at the hospital and tests at the lab; the other parts on their own pages. */
  cancel: z.object({
    appointment: CancelSchema,
    labOrder: CancelSchema.optional(),
    /** By test id. */
    tests: z.record(z.string(), CancelSchema),
  }),
  money: z.object({
    /** What the parts not cancelled cost. */
    total: z.number().int(),
    paid: z.number().int(),
    /** Back with the patient. */
    refunded: z.number().int(),
    /** On its way back, or to be collected at the hospital. */
    refundPending: z.number().int(),
    /** Still to pay. */
    due: z.number().int(),
    /** One for everything, or one per part when they were paid apart. */
    invoices: z.array(z.object({ paymentId: z.string(), receiptNo: z.string() })),
    refunds: z.array(PaymentRefundSchema.extend({ paymentId: z.string(), method: z.enum(PAYMENT_METHODS) })),
  }),
  createdAt: z.string(),
});
export type BookingDto = z.infer<typeof BookingSchema>;

/** open: something is still to happen, so half-done bookings stay here · closed: the rest. */
export const myBookingsQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(['open', 'closed']).default('open'),
});
export type MyBookingsQuery = z.infer<typeof myBookingsQuerySchema>;

export const labQueueQuerySchema = z.object({
  branchId: objectIdSchema.optional(),
  /** Defaults to today (hospital time). */
  date: dateOnlySchema.optional(),
});
export type LabQueueQuery = z.infer<typeof labQueueQuerySchema>;

/**
 * One person in the sample collection queue. Of a doctor visit booked with it only where it stands
 * is shown, so the lab knows whether to wait: no doctor, reason or prescription.
 */
export const LabTicketSchema = z.object({
  orderId: z.string(),
  orderNo: z.string(),
  /** Their number in the queue; none until they are checked in. */
  ticketNo: z.number().int().optional(),
  bookingNo: z.string().optional(),
  name: z.string(),
  phone: z.string().optional(),
  branch: nameRefSchema,
  date: z.string(),
  /** When in the day they come: the morning fasting window, or any time in lab hours. */
  collectionWindow: LabOrderSchema.shape.collectionWindow,
  /** expected: not here yet · waiting: checked in, sample to be taken · collected · report_ready. */
  state: z.enum(['expected', 'waiting', 'collected', 'report_ready']),
  status: LabOrderSchema.shape.status,
  tests: z.array(
    z.object({
      name: z.string(),
      code: z.string(),
      sampleType: z.string().optional(),
      fastingHours: z.number().optional(),
      /** A package: the tests it is made of, for the lab. */
      includes: z
        .array(z.object({ name: z.string(), code: z.string(), sampleType: z.string().optional() }))
        .optional(),
    }),
  ),
  notes: z.string().optional(),
  paymentStatus: LabOrderSchema.shape.paymentStatus,
  total: z.number().int(),
  checkedInAt: z.string().optional(),
  sampleCollectedAt: z.string().optional(),
  /** When the last of the reports should be ready. */
  reportExpectedAt: z.string().optional(),
  doctorVisit: z
    .object({
      time: z.string(),
      state: z.enum(['later', 'expected', 'waiting', 'with_doctor', 'done', 'not_coming']),
    })
    .optional(),
});
export type LabTicketDto = z.infer<typeof LabTicketSchema>;

export const LabQueueSchema = z.object({
  date: z.string(),
  summary: z.object({
    waiting: z.number().int(),
    expected: z.number().int(),
    collected: z.number().int(),
    reportReady: z.number().int(),
  }),
  /** Waiting first, by number; then expected; then done. */
  tickets: z.array(LabTicketSchema),
});
export type LabQueueDto = z.infer<typeof LabQueueSchema>;

/**
 * What the sample collection counter needs about one person, and nothing more: who they are, the
 * tests to take, fasting and preparation, and that the order is confirmed and paid. No doctor's
 * notes, prices or other billing.
 */
export const SampleCardSchema = z.object({
  orderId: z.string(),
  orderNo: z.string(),
  bookingNo: z.string().optional(),
  ticketNo: z.number().int().optional(),
  person: z.object({
    name: z.string(),
    /** Whole years, from the date of birth on file. */
    age: z.number().int().optional(),
    gender: z.enum(['male', 'female', 'other']).optional(),
    /** For a family member of the account holder: how they are related. */
    relation: z.string().optional(),
    phone: z.string().optional(),
  }),
  /** Where they are: as in the queue (expected, waiting, collected, report_ready). */
  state: LabTicketSchema.shape.state,
  checkedInAt: z.string().optional(),
  sampleCollectedAt: z.string().optional(),
  /** The day the tests are booked for, and when in it. */
  date: z.string(),
  collectionWindow: LabOrderSchema.shape.collectionWindow,
  tests: z.array(
    z.object({
      name: z.string(),
      code: z.string(),
      sampleType: z.string().optional(),
      fastingHours: z.number().optional(),
      preparation: z.string().optional(),
      /** A package: the tests it is made of, for the lab. */
      includes: z
        .array(z.object({ name: z.string(), code: z.string(), sampleType: z.string().optional() }))
        .optional(),
      status: z.enum(['to_collect', 'collected', 'processing', 'report_ready', 'cancelled']),
    }),
  ),
  /** The longest fasting any of the tests to take needs (0: none). */
  fastingHours: z.number(),
  branch: nameRefSchema,
  orderStatus: LabOrderSchema.shape.status,
  paymentStatus: LabOrderSchema.shape.paymentStatus,
  /** Nothing to pay (free or fully discounted). */
  free: z.boolean(),
  /** Note written when ordering (not a doctor's note). */
  notes: z.string().optional(),
});
export type SampleCardDto = z.infer<typeof SampleCardSchema>;

export const doctorLabsQuerySchema = z.object({
  date: dateOnlySchema.optional(),
  doctorId: objectIdSchema.optional(),
});

/** For the doctor's own patients of the day who also have lab tests: how far those are. */
export const DoctorLabSchema = z.object({
  appointmentId: z.string(),
  tests: z.number().int(),
  state: z.enum(['not_yet', 'at_lab', 'collected', 'report_ready']),
});
export type DoctorLabDto = z.infer<typeof DoctorLabSchema>;
