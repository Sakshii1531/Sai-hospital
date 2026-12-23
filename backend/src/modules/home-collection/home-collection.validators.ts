import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  amountSchema,
  birthDateSchema,
  dateOnlySchema,
  nameRefSchema,
  objectIdSchema,
  personNameSchema,
  phoneSchema,
  timeSchema,
  titleSchema,
} from '../../core/http/schemas.js';
import { ForMemberSchema } from '../family/index.js';
import { ageSchema, IntakeSchema } from '../intake/index.js';
import { membershipChoiceSchema } from '../memberships/index.js';
import { bookingFormFields } from '../appointments/index.js';
import {
  BOOKING_PAYMENT_STATUSES,
  BOOKING_STATUSES,
  FAILURE_REASONS,
  PAYMENT_MODES,
} from './booking.model.js';
import { REFUND_PROVIDERS, REFUND_STATUSES } from './refund.model.js';
import { REPORT_STATUSES } from './report.model.js';
import { SAMPLE_REJECTION_REASONS, SAMPLE_STATUSES } from './sample.model.js';
import { NOTIFICATION_EVENTS } from './settings.model.js';

// ─── Shared pieces ────────────────────────────────────────────────────────────

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');

const text = (max: number, min = 1) => z.string().trim().min(min).max(max);

/** Sent with every visit update, so a double click or a retry after a network failure is applied once. */
const clientEventIdSchema = z
  .string()
  .trim()
  .regex(/^[\w-]{8,64}$/, 'Invalid event id');

const addressFields = {
  label: text(30),
  houseNo: text(60),
  street: text(120),
  locality: titleSchema(2, 80),
  city: titleSchema(2, 60),
  state: text(60).optional(),
  pincode: pincodeSchema,
  landmark: text(120).optional(),
};
export const addressInputSchema = z.object(addressFields);

const AddressFieldsSchema = z.object({
  label: z.string(),
  houseNo: z.string(),
  street: z.string(),
  locality: z.string(),
  city: z.string(),
  state: z.string().optional(),
  pincode: z.string(),
  landmark: z.string().optional(),
});

// ─── Saved addresses ──────────────────────────────────────────────────────────

export const PatientAddressSchema = AddressFieldsSchema.extend({
  id: z.string(),
  isDefault: z.boolean(),
  /** Whether home collection is offered at this PIN code right now. */
  serviceable: z.boolean(),
  createdAt: z.string(),
});
export type PatientAddressDto = z.infer<typeof PatientAddressSchema>;

export const createAddressSchema = addressInputSchema.extend({ isDefault: z.boolean().optional() });
export type CreateAddressInput = z.infer<typeof createAddressSchema>;

export const updateAddressSchema = z
  .object({ ...addressFields, isDefault: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;

// ─── Public configuration, serviceability, slots, quote ───────────────────────

export const PublicConfigSchema = z.object({
  enabled: z.boolean(),
  collectionCharge: z.number().int(),
  freeCollectionAbove: z.number().int(),
  taxPercent: z.number(),
  allowOnlinePayment: z.boolean(),
  allowCashOnCollection: z.boolean(),
  maxDaysAhead: z.number().int(),
  freeCancellationHours: z.number(),
  lateCancellationFeePercent: z.number(),
  rescheduleCutoffHours: z.number(),
  maxReschedules: z.number().int(),
  refundPolicyText: z.string().optional(),
  paymentHoldMinutes: z.number().int(),
  /** Cities with at least one serviceable PIN code, for the "we serve" hint. */
  cities: z.array(z.string()),
});
export type PublicConfigDto = z.infer<typeof PublicConfigSchema>;

export const serviceabilityQuerySchema = z.object({ pincode: pincodeSchema });

export const ServiceabilitySchema = z.object({
  pincode: z.string(),
  serviceable: z.boolean(),
  area: z.string().optional(),
  city: z.string().optional(),
  branch: nameRefSchema.optional(),
  /** Visit charge for this area before any waiver. */
  collectionCharge: z.number().int().optional(),
  message: z.string().optional(),
});
export type ServiceabilityDto = z.infer<typeof ServiceabilitySchema>;

export const slotsQuerySchema = z
  .object({
    date: dateOnlySchema,
    /** Patients: the PIN code of the address. */
    pincode: pincodeSchema.optional(),
    /** Staff rescheduling a booking: its branch. */
    branchId: objectIdSchema.optional(),
  })
  .refine((q) => q.pincode || q.branchId, { path: ['pincode'], message: 'Give a PIN code' });
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const SlotSchema = z.object({
  start: z.string(),
  end: z.string(),
  capacity: z.number().int(),
  available: z.number().int(),
  bookable: z.boolean(),
  /** Why it can't be booked: full, too soon, no technician on duty. */
  reason: z.string().optional(),
});

export const SlotDaySchema = z.object({
  date: z.string(),
  /** Set when there are no collections at all that day (holiday, day off, paused). */
  closedReason: z.string().optional(),
  slots: z.array(SlotSchema),
});
export type SlotDayDto = z.infer<typeof SlotDaySchema>;

const testIdsSchema = z
  .array(objectIdSchema)
  .min(1, 'Choose at least one test')
  .max(30)
  .refine((ids) => new Set(ids).size === ids.length, 'Each test can be chosen once');

export const quoteSchema = z.object({
  testIds: testIdsSchema,
  pincode: pincodeSchema,
  familyMemberId: objectIdSchema.optional(),
  membership: membershipChoiceSchema.optional(),
});
export type QuoteInput = z.infer<typeof quoteSchema>;

export const PricingSchema = z.object({
  subtotal: z.number().int(),
  discount: z.number().int(),
  collectionCharge: z.number().int(),
  taxPercent: z.number(),
  tax: z.number().int(),
  total: z.number().int(),
});

export const BookingItemSchema = z.object({
  testId: z.string(),
  name: z.string(),
  code: z.string(),
  category: z.string(),
  sampleType: z.string(),
  preparation: z.string().optional(),
  fastingHours: z.number().int().optional(),
  turnaroundHours: z.number().int(),
  price: z.number().int(),
  /** A package: the tests it is made of. */
  includes: z
    .array(z.object({ name: z.string(), code: z.string(), sampleType: z.string().optional() }))
    .optional(),
});

export const QuoteSchema = z.object({
  items: z.array(BookingItemSchema),
  pricing: PricingSchema,
  /** The longest fasting any chosen test needs (0: none). */
  fastingHours: z.number().int(),
  /** Each test's instructions, plus the general ones for a home visit. */
  preparation: z.array(z.object({ test: z.string(), instruction: z.string() })),
  generalInstructions: z.array(z.string()),
  area: z.string(),
  branch: nameRefSchema,
});
export type QuoteDto = z.infer<typeof QuoteSchema>;

// ─── Bookings ─────────────────────────────────────────────────────────────────

const patientDetailsSchema = z
  .object({
    name: personNameSchema,
    phone: phoneSchema,
    gender: z.enum(['male', 'female', 'other']),
    dateOfBirth: birthDateSchema.optional(),
    /** Enough without a date of birth, which wins when both are given. */
    age: ageSchema.optional(),
  })
  .refine((v) => v.dateOfBirth !== undefined || v.age !== undefined, {
    path: ['age'],
    message: 'Enter the age or the date of birth',
  });

export const createBookingSchema = z
  .object({
    ...bookingFormFields,
    /** A fresh random id per booking attempt (e.g. crypto.randomUUID()). */
    idempotencyKey: z
      .string()
      .trim()
      .regex(/^[\w-]{8,64}$/, 'Invalid request id'),
    testIds: testIdsSchema,
    familyMemberId: objectIdSchema.optional(),
    patientDetails: patientDetailsSchema,
    /** A saved address, or a new one (optionally saved for next time). */
    addressId: objectIdSchema.optional(),
    address: addressInputSchema.optional(),
    saveAddress: z.boolean().optional(),
    date: dateOnlySchema,
    slotStart: timeSchema,
    paymentMode: z.enum(PAYMENT_MODES),
    notes: z.string().trim().max(500).optional(),
    /** The patient confirmed they read the preparation instructions. */
    preparationAcknowledged: z.literal(true, {
      error: 'Please confirm you have read the preparation instructions',
    }),
  })
  .refine((v) => Boolean(v.addressId) !== Boolean(v.address), {
    path: ['address'],
    message: 'Choose a saved address or enter a new one',
  });
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const TechnicianBriefSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  employeeCode: z.string(),
});

export const SampleSchema = z.object({
  id: z.string(),
  sampleCode: z.string(),
  sampleType: z.string(),
  testIds: z.array(z.string()),
  tests: z.array(z.string()),
  status: z.enum(SAMPLE_STATUSES),
  attempt: z.number().int(),
  collectedAt: z.string().optional(),
  notCollectedReason: z.string().optional(),
  receivedAt: z.string().optional(),
  rejection: z
    .object({
      reason: z.enum(SAMPLE_REJECTION_REASONS),
      note: z.string().optional(),
      recollect: z.boolean(),
      at: z.string(),
    })
    .optional(),
  /** Superseded by a recollected sample. */
  replaced: z.boolean(),
});
export type SampleDto = z.infer<typeof SampleSchema>;

export const CollectionReportSchema = z.object({
  id: z.string(),
  testIds: z.array(z.string()),
  tests: z.array(z.string()),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number().int(),
  status: z.enum(REPORT_STATUSES),
  uploadedAt: z.string(),
  uploadedBy: z.string().optional(),
  approvedAt: z.string().optional(),
  approvedBy: z.string().optional(),
  rejectionNote: z.string().optional(),
});
export type CollectionReportDto = z.infer<typeof CollectionReportSchema>;

export const TimelineEntrySchema = z.object({
  action: z.string(),
  toStatus: z.string().optional(),
  at: z.string(),
  note: z.string().optional(),
  /** Staff only: who did it. Patients see the role at most. */
  actor: z.object({ name: z.string(), role: z.string() }).optional(),
});

export const BookingSchema = z.object({
  id: z.string(),
  bookingNo: z.string(),
  status: z.enum(BOOKING_STATUSES),
  /** The patient: email ("" if none), and their phone when known. */
  patient: z.object({ id: z.string(), name: z.string(), email: z.string(), phone: z.string().optional() }),
  forMember: ForMemberSchema.optional(),
  patientDetails: z.object({
    name: z.string(),
    phone: z.string().optional(),
    gender: z.enum(['male', 'female', 'other']),
    dateOfBirth: z.string().optional(),
    age: z.number().int(),
  }),
  /** The patient's details as typed on the booking form. */
  intake: IntakeSchema.optional(),
  /** Hidden from laboratory staff. */
  address: AddressFieldsSchema.optional(),
  area: z.string(),
  branch: nameRefSchema,
  items: z.array(BookingItemSchema),
  pricing: PricingSchema,
  date: z.string(),
  slot: z.object({ start: z.string(), end: z.string() }),
  startsAt: z.string(),
  paymentMode: z.enum(PAYMENT_MODES),
  paymentStatus: z.enum(BOOKING_PAYMENT_STATUSES),
  paidAmount: z.number().int(),
  refundedAmount: z.number().int(),
  /** Online bookings: pay before this or the slot is released. */
  holdExpiresAt: z.string().optional(),
  technician: TechnicianBriefSchema.optional(),
  delay: z.object({ etaMinutes: z.number().int(), note: z.string().optional(), at: z.string() }).optional(),
  /** The window has ended and the technician has not reached yet. */
  isLate: z.boolean(),
  collection: z
    .object({
      identityVerified: z.boolean(),
      idProofType: z.string().optional(),
      preparationFollowed: z.boolean(),
      at: z.string(),
    })
    .optional(),
  failure: z
    .object({ reason: z.enum(FAILURE_REASONS), note: z.string().optional(), at: z.string() })
    .optional(),
  /**
   * The patient's view, while the technician is on the way: the code they tell the technician
   * before the samples are taken (when the hospital asks for one).
   */
  collectionOtp: z.string().optional(),
  /** Staff: the technician must enter the patient's code to mark the samples collected. */
  otpRequired: z.boolean(),
  /** collection_failed: the last day the patient can give the sample at the hospital lab instead. */
  labVisitUntil: z.string().optional(),
  /** Moving to the hospital lab after a hospital-side miss: the home-visit fee given back. */
  labVisitRefund: z.number().int().optional(),
  /** moved_to_lab: the hospital lab order that took over. */
  labOrder: z.object({ id: z.string(), orderNo: z.string() }).optional(),
  cancellation: z
    .object({ reason: z.string(), by: z.enum(['patient', 'admin', 'system']), at: z.string() })
    .optional(),
  samples: z.array(SampleSchema),
  /** Patients see approved reports only, and only once the booking is paid. */
  reports: z.array(CollectionReportSchema),
  reportsLocked: z.boolean(),
  expectedReportAt: z.string().optional(),
  /** When every report was ready (completed bookings). */
  completedAt: z.string().optional(),
  reportDelayed: z.boolean(),
  visit: z.number().int(),
  rescheduleCount: z.number().int(),
  notes: z.string().optional(),
  /** What the patient may do now under the hospital's policy. */
  canCancel: z.boolean(),
  canReschedule: z.boolean(),
  /** What cancelling now would refund. */
  cancelRefund: z.number().int(),
  /** Patient view, when cancelling keeps money: the one fee kept, and why. */
  cancelFee: z.number().int().optional(),
  cancelFeeReason: z.enum(['missed_visit', 'late_cancellation']).optional(),
  /** Only on single-booking responses. */
  timeline: z.array(TimelineEntrySchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BookingDto = z.infer<typeof BookingSchema>;

export const BOOKING_VIEWS = ['active', 'past'] as const;

export const myBookingsQuerySchema = paginationQuerySchema.extend({
  view: z.enum(BOOKING_VIEWS).optional(),
});
export type MyBookingsQuery = z.infer<typeof myBookingsQuerySchema>;

/** Admin shortcuts to what needs someone's attention. */
export const ATTENTION_FILTERS = [
  'needs_approval',
  'unassigned',
  'late',
  'failed',
  'reschedule',
  'recollection',
  'delayed_reports',
  'refunds',
] as const;

export const listBookingsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(BOOKING_STATUSES).optional(),
  paymentStatus: z.enum(BOOKING_PAYMENT_STATUSES).optional(),
  branchId: objectIdSchema.optional(),
  technicianId: objectIdSchema.optional(),
  patientId: objectIdSchema.optional(),
  date: dateOnlySchema.optional(),
  attention: z.enum(ATTENTION_FILTERS).optional(),
  /** Booking no., patient name or phone. */
  search: z.string().trim().min(1).max(60).optional(),
});
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;

export const SummarySchema = z.object({
  byStatus: z.record(z.enum(BOOKING_STATUSES), z.number().int()),
  attention: z.record(z.enum(ATTENTION_FILTERS), z.number().int()),
  today: z.number().int(),
});
export type SummaryDto = z.infer<typeof SummarySchema>;

export const cancelBookingSchema = z
  .object({
    reason: z.string().trim().min(3, 'Tell us why').max(300).optional(),
    /** Admin only: refund this much instead of the policy amount. */
    refundAmount: amountSchema.optional(),
  })
  .default({});
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

export const rescheduleSchema = z.object({
  date: dateOnlySchema,
  slotStart: timeSchema,
  reason: z.string().trim().max(300).optional(),
});
export type RescheduleInput = z.infer<typeof rescheduleSchema>;

/** A missed collection: give the sample at the hospital lab on this day instead. */
export const visitLabSchema = z.object({ date: dateOnlySchema });
export type VisitLabInput = z.infer<typeof visitLabSchema>;

export const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason').max(300) });
export type ReasonInput = z.infer<typeof reasonSchema>;

export const assignSchema = z.object({ technicianId: objectIdSchema });
export type AssignInput = z.infer<typeof assignSchema>;

export const ActivitySchema = z.object({
  id: z.string(),
  action: z.string(),
  fromStatus: z.string().optional(),
  toStatus: z.string().optional(),
  actor: z.object({ id: z.string(), name: z.string(), role: z.string() }).optional(),
  sampleId: z.string().optional(),
  note: z.string().optional(),
  visibleToPatient: z.boolean(),
  occurredAt: z.string(),
  createdAt: z.string(),
});
export type ActivityDto = z.infer<typeof ActivitySchema>;

// ─── Refunds ──────────────────────────────────────────────────────────────────

export const RefundSchema = z.object({
  id: z.string(),
  refundNo: z.string(),
  bookingId: z.string(),
  bookingNo: z.string(),
  patient: z.object({ id: z.string(), name: z.string() }),
  amount: z.number().int(),
  reason: z.string(),
  status: z.enum(REFUND_STATUSES),
  provider: z.enum(REFUND_PROVIDERS),
  gatewayRefundId: z.string().optional(),
  reference: z.string().optional(),
  failureReason: z.string().optional(),
  attempts: z.number().int(),
  processedAt: z.string().optional(),
  createdAt: z.string(),
});
export type RefundDto = z.infer<typeof RefundSchema>;

export const manualRefundSchema = z.object({
  amount: amountSchema.min(1),
  reason: z.string().trim().min(3).max(300),
});
export type ManualRefundInput = z.infer<typeof manualRefundSchema>;

export const listRefundsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(REFUND_STATUSES).optional(),
  bookingId: objectIdSchema.optional(),
});
export type ListRefundsQuery = z.infer<typeof listRefundsQuerySchema>;

export const refundProcessedSchema = z.object({ reference: z.string().trim().min(2).max(120) });

// ─── Technicians ──────────────────────────────────────────────────────────────

const workingHoursSchema = z
  .object({ day: z.number().int().min(0).max(6), start: timeSchema, end: timeSchema })
  .refine((h) => h.start < h.end, { path: ['end'], message: 'End after the start' });
const uniqueDates = (days: Array<{ date: string }>) => new Set(days.map((d) => d.date)).size === days.length;
const leaveSchema = z.object({ date: dateOnlySchema, reason: z.string().trim().max(120).optional() });

const technicianFields = {
  name: personNameSchema,
  phone: phoneSchema,
  employeeCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/, '2–20 letters, digits or dashes'),
  branchId: objectIdSchema,
  schedule: z.array(workingHoursSchema).max(21),
  leaves: z.array(leaveSchema).max(366).refine(uniqueDates, 'Each leave day can be listed once'),
};

export const createTechnicianSchema = z.object({
  ...technicianFields,
  leaves: technicianFields.leaves.optional(),
});
export type CreateTechnicianInput = z.infer<typeof createTechnicianSchema>;

export const updateTechnicianSchema = z
  .object({ ...technicianFields, isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateTechnicianInput = z.infer<typeof updateTechnicianSchema>;

export const TechnicianSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  employeeCode: z.string(),
  branch: nameRefSchema,
  schedule: z.array(z.object({ day: z.number().int(), start: z.string(), end: z.string() })),
  leaves: z.array(z.object({ date: z.string(), reason: z.string().optional() })),
  isActive: z.boolean(),
  createdAt: z.string(),
});
export type TechnicianDto = z.infer<typeof TechnicianSchema>;

export const listTechniciansQuerySchema = paginationQuerySchema.extend({
  branchId: objectIdSchema.optional(),
  isActive: z.stringbool().optional(),
  search: z.string().trim().min(1).max(60).optional(),
});
export type ListTechniciansQuery = z.infer<typeof listTechniciansQuerySchema>;

/** A technician who could take a booking, and why not when they can't. */
export const TechnicianOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  employeeCode: z.string(),
  available: z.boolean(),
  reason: z.string().optional(),
  /** Bookings they already have that day. */
  bookingsThatDay: z.number().int(),
});

// ─── Settings ─────────────────────────────────────────────────────────────────

const slotWindowSchema = z
  .object({ start: timeSchema, end: timeSchema })
  .refine((s) => s.start < s.end, { path: ['end'], message: 'End after the start' });

const templateSchema = z.object({
  event: z.enum(NOTIFICATION_EVENTS),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(600),
});

const areaSchema = z.object({
  pincode: pincodeSchema,
  area: titleSchema(2, 80),
  city: titleSchema(2, 60),
  branchId: objectIdSchema,
  extraCharge: amountSchema.max(5000),
  isActive: z.boolean(),
});

const settingsFields = {
  enabled: z.boolean(),
  areas: z
    .array(areaSchema)
    .max(2000)
    .refine((a) => new Set(a.map((x) => x.pincode)).size === a.length, 'Each PIN code can be listed once'),
  collectionCharge: amountSchema.max(10_000),
  freeCollectionAbove: amountSchema,
  taxPercent: z.number().min(0).max(28),
  slots: z.array(slotWindowSchema).min(1).max(24),
  slotCapacity: z.number().int().min(1).max(500),
  workingDays: z
    .array(z.number().int().min(0).max(6))
    .refine((d) => new Set(d).size === d.length, 'Each day once'),
  holidays: z
    .array(z.object({ date: dateOnlySchema, reason: z.string().trim().max(120) }))
    .max(366)
    .refine(uniqueDates, 'Each holiday can be listed once'),
  maxDaysAhead: z.number().int().min(1).max(90),
  minLeadMinutes: z
    .number()
    .int()
    .min(0)
    .max(48 * 60),
  paymentHoldMinutes: z.number().int().min(5).max(120),
  allowOnlinePayment: z.boolean(),
  allowCashOnCollection: z.boolean(),
  /** The technician asks for the code shown in the patient's app before taking the samples. */
  collectionOtp: z.boolean(),
  freeCancellationHours: z.number().min(0).max(168),
  lateCancellationFeePercent: z.number().min(0).max(100),
  rescheduleCutoffHours: z.number().min(0).max(168),
  maxReschedules: z.number().int().min(0).max(10),
  refundPolicyText: z.string().trim().max(1000),
  channels: z.object({ email: z.boolean(), sms: z.boolean(), whatsapp: z.boolean() }),
  templates: z.array(templateSchema).max(NOTIFICATION_EVENTS.length),
};

export const updateSettingsSchema = z
  .object(settingsFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateHomeCollectionSettingsInput = z.infer<typeof updateSettingsSchema>;

export const HomeCollectionSettingsSchema = z.object({
  enabled: z.boolean(),
  areas: z.array(
    z.object({
      pincode: z.string(),
      area: z.string(),
      city: z.string(),
      branchId: z.string(),
      branchName: z.string(),
      extraCharge: z.number().int(),
      isActive: z.boolean(),
    }),
  ),
  collectionCharge: z.number().int(),
  freeCollectionAbove: z.number().int(),
  taxPercent: z.number(),
  slots: z.array(z.object({ start: z.string(), end: z.string() })),
  slotCapacity: z.number().int(),
  workingDays: z.array(z.number().int()),
  holidays: z.array(z.object({ date: z.string(), reason: z.string() })),
  maxDaysAhead: z.number().int(),
  minLeadMinutes: z.number().int(),
  paymentHoldMinutes: z.number().int(),
  allowOnlinePayment: z.boolean(),
  allowCashOnCollection: z.boolean(),
  collectionOtp: z.boolean(),
  freeCancellationHours: z.number(),
  lateCancellationFeePercent: z.number(),
  rescheduleCutoffHours: z.number(),
  maxReschedules: z.number().int(),
  refundPolicyText: z.string().optional(),
  channels: z.object({ email: z.boolean(), sms: z.boolean(), whatsapp: z.boolean() }),
  /** Every event's wording: the saved override or the default. */
  templates: z.array(
    z.object({
      event: z.enum(NOTIFICATION_EVENTS),
      title: z.string(),
      body: z.string(),
      isDefault: z.boolean(),
    }),
  ),
  /** Placeholders usable in templates. */
  templateVariables: z.array(z.string()),
  updatedAt: z.string().optional(),
});
export type HomeCollectionSettingsDto = z.infer<typeof HomeCollectionSettingsSchema>;

/** After saving: bookings moved because a new holiday fell on their day. */
export const SettingsSavedSchema = z.object({
  settings: HomeCollectionSettingsSchema,
  bookingsNeedingReschedule: z.number().int(),
});

// ─── The visit (admin records what the technician reports) ────────────────────

const occurredAtSchema = z.iso.datetime({ offset: true }).optional();

export const visitStatusSchema = z.object({
  status: z.enum(['on_the_way', 'reached']),
  clientEventId: clientEventIdSchema,
  occurredAt: occurredAtSchema,
});
export type VisitStatusInput = z.infer<typeof visitStatusSchema>;

export const delaySchema = z.object({
  etaMinutes: z.number().int().min(5).max(240),
  note: z.string().trim().max(200).optional(),
  clientEventId: clientEventIdSchema,
});
export type DelayInput = z.infer<typeof delaySchema>;

export const ID_PROOF_TYPES = ['aadhaar', 'pan', 'driving_licence', 'passport', 'voter_id', 'other'] as const;

export const collectSchema = z.object({
  clientEventId: clientEventIdSchema,
  occurredAt: occurredAtSchema,
  identityVerified: z.literal(true, { error: "Verify the patient's identity before collecting" }),
  idProofType: z.enum(ID_PROOF_TYPES).optional(),
  /** Fasting and other instructions were followed. */
  preparationFollowed: z.boolean(),
  samples: z
    .array(
      z
        .object({
          sampleId: objectIdSchema,
          collected: z.boolean(),
          /** The label with the sample code is on the container. */
          labelled: z.boolean().optional(),
          reason: z.string().trim().max(200).optional(),
        })
        .refine((s) => !s.collected || s.labelled === true, {
          path: ['labelled'],
          message: 'Label the sample before marking it collected',
        })
        .refine((s) => s.collected || Boolean(s.reason), {
          path: ['reason'],
          message: 'Say why it was not collected',
        }),
    )
    .min(1),
  /** Cash-on-collection bookings: how the patient paid the technician. */
  payment: z.object({ method: z.enum(['cash', 'upi', 'card']) }).optional(),
  /** The code shown in the patient's app, when the hospital asks for one. */
  otp: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter the 4-digit code')
    .optional(),
  note: z.string().trim().max(300).optional(),
});
export type CollectInput = z.infer<typeof collectSchema>;

export const failVisitSchema = z.object({
  reason: z.enum(FAILURE_REASONS),
  note: z.string().trim().max(300).optional(),
  clientEventId: clientEventIdSchema,
  occurredAt: occurredAtSchema,
});
export type FailVisitInput = z.infer<typeof failVisitSchema>;

export const handoverSchema = z.object({
  clientEventId: clientEventIdSchema,
  occurredAt: occurredAtSchema,
});
export type HandoverInput = z.infer<typeof handoverSchema>;

// ─── Laboratory ───────────────────────────────────────────────────────────────

export const LabSampleSchema = SampleSchema.extend({
  booking: z.object({
    id: z.string(),
    bookingNo: z.string(),
    status: z.enum(BOOKING_STATUSES),
    patientName: z.string(),
    gender: z.enum(['male', 'female', 'other']),
    age: z.number().int(),
    date: z.string(),
    branch: nameRefSchema,
  }),
});
export type LabSampleDto = z.infer<typeof LabSampleSchema>;

export const listSamplesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(SAMPLE_STATUSES).optional(),
  /** Sample code or booking no. */
  search: z.string().trim().min(1).max(40).optional(),
  bookingId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
});
export type ListSamplesQuery = z.infer<typeof listSamplesQuerySchema>;

export const sampleStatusSchema = z.object({
  status: z.enum(['received', 'processing', 'processing_completed', 'report_generated']),
  note: z.string().trim().max(300).optional(),
});
export type SampleStatusInput = z.infer<typeof sampleStatusSchema>;

export const rejectSampleSchema = z.object({
  reason: z.enum(SAMPLE_REJECTION_REASONS),
  note: z.string().trim().max(300).optional(),
  /** Ask for a new sample (the booking goes back for a technician visit). */
  recollect: z.boolean(),
});
export type RejectSampleInput = z.infer<typeof rejectSampleSchema>;

/** Multipart form fields beside the file. */
export const uploadReportFieldsSchema = z.object({
  /** Comma-separated test ids the file reports on. */
  testIds: z
    .string()
    .trim()
    .min(1, 'Choose the tests this report covers')
    .transform((v) => [
      ...new Set(
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(objectIdSchema).min(1, 'Choose the tests this report covers')),
});

export const rejectReportSchema = z.object({ note: z.string().trim().min(3).max(300) });

export const bookingReportParamsSchema = z.object({ id: objectIdSchema, reportId: objectIdSchema });
export type BookingReportParams = z.infer<typeof bookingReportParamsSchema>;

export const ReportLinkSchema = z.object({ url: z.string(), expiresAt: z.string() });

export const ReportQueueItemSchema = CollectionReportSchema.extend({
  booking: z.object({ id: z.string(), bookingNo: z.string(), patientName: z.string() }),
});

export const TechnicianUpdatedSchema = z.object({
  technician: TechnicianSchema,
  /** Upcoming visits taken off this technician because they can no longer do them. */
  unassignedBookings: z.number().int(),
});
