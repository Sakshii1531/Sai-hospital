import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  amountSchema,
  dateOnlySchema,
  nameRefSchema,
  objectIdSchema,
  phoneSchema,
  timeSchema,
  titleSchema,
} from '../../core/http/schemas.js';
import { bookingFormFields } from '../appointments/index.js';
import { ForMemberSchema } from '../family/index.js';
import {
  FEE_REASONS,
  FEE_SOURCES,
  HOME_VISIT_PAYMENT_STATUSES,
  HOME_VISIT_STATUSES,
  MISSED_BY,
} from './home-visit.model.js';

const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code');
const text = (max: number, min = 1) => z.string().trim().min(min).max(max);

export const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

/** Query form of a location: both or neither. */
const locationQuery = {
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
};
const wholeLocation = (q: { latitude?: number; longitude?: number }) =>
  (q.latitude === undefined) === (q.longitude === undefined);
const wholeLocationIssue = { message: 'Give both latitude and longitude, or neither', path: ['longitude'] };

export const homeAddressSchema = z.object({
  label: text(30).default('Home'),
  houseNo: text(60),
  street: text(120),
  locality: titleSchema(2, 80),
  city: titleSchema(2, 60),
  state: text(60).optional(),
  pincode: pincodeSchema,
  landmark: text(120).optional(),
});

const AddressSchema = z.object({
  label: z.string(),
  houseNo: z.string(),
  street: z.string(),
  locality: z.string(),
  city: z.string(),
  state: z.string().optional(),
  pincode: z.string(),
  landmark: z.string().optional(),
});

// ─── Rules, coverage, times, price ──────────────────────────────────────────

export const HomeVisitConfigSchema = z.object({
  enabled: z.boolean(),
  defaultFee: z.number().int(),
  visitMinutes: z.number().int(),
  travelBufferMinutes: z.number().int(),
  minNoticeHours: z.number(),
  maxDaysAhead: z.number().int(),
  freeCancellationHours: z.number(),
  lateCancellationFee: z.number().int(),
  missedVisitFee: z.number().int(),
  validityDays: z.number().int(),
  rescheduleCutoffHours: z.number(),
  maxReschedules: z.number().int(),
});
export type HomeVisitConfigDto = z.infer<typeof HomeVisitConfigSchema>;

export const serviceabilityQuerySchema = z
  .object({
    pincode: pincodeSchema,
    ...locationQuery,
    /** With a doctor: whether that doctor's branch serves the address. */
    doctorId: objectIdSchema.optional(),
  })
  .refine(wholeLocation, wholeLocationIssue);
export type ServiceabilityQuery = z.infer<typeof serviceabilityQuerySchema>;

export const HomeVisitServiceabilitySchema = z.object({
  pincode: z.string(),
  serviceable: z.boolean(),
  /** The branches whose doctors visit this address, the best first. */
  branches: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      by: z.enum(['pincode', 'radius']),
      distanceKm: z.number().optional(),
    }),
  ),
  /** With doctorId: whether that doctor's branch serves the address. */
  doctorCovers: z.boolean().optional(),
  /** What to tell the patient: who serves them, or what to book instead. */
  message: z.string(),
  /** Out of range: what the patient can book instead. */
  alternatives: z.array(z.enum(['hospital_visit', 'video_consultation'])),
});
export type HomeVisitServiceabilityDto = z.infer<typeof HomeVisitServiceabilitySchema>;

export const homeAvailabilityQuerySchema = z.object({
  doctorId: objectIdSchema,
  date: dateOnlySchema,
  /** Moving this visit: its own time doesn't count as taken. */
  visitId: objectIdSchema.optional(),
});
export type HomeAvailabilityQuery = z.infer<typeof homeAvailabilityQuerySchema>;

export const HomeAvailabilitySchema = z.object({
  doctorId: z.string(),
  date: z.string(),
  visitMinutes: z.number().int(),
  travelBufferMinutes: z.number().int(),
  minNoticeHours: z.number(),
  slots: z.array(z.object({ time: z.string(), startsAt: z.string(), available: z.boolean() })),
});
export type HomeAvailabilityDto = z.infer<typeof HomeAvailabilitySchema>;

export const homeQuoteQuerySchema = z
  .object({
    doctorId: objectIdSchema,
    date: dateOnlySchema,
    pincode: pincodeSchema,
    ...locationQuery,
    familyMemberId: objectIdSchema.optional(),
    /** The member ID to price with, or "none" (as the booking form chose it). */
    membership: bookingFormFields.membership,
  })
  .refine(wholeLocation, wholeLocationIssue);
export type HomeQuoteQuery = z.infer<typeof homeQuoteQuerySchema>;

const PricingSchema = z.object({
  /** The doctor's consultation fee. */
  consultationBase: z.number().int(),
  /** Follow-up or membership discount on the consultation. */
  discount: z.number().int(),
  consultationFee: z.number().int(),
  homeVisitFee: z.number().int(),
  feeSource: z.enum(FEE_SOURCES),
  /** Paid online, at once: the consultation and the home-visit fee. */
  total: z.number().int(),
});

export const HomeQuoteSchema = PricingSchema.extend({
  /** Why there is a discount: "Follow-up price", "Membership discount"… */
  discountReason: z.string().optional(),
  /** The fees that could apply later, so the patient knows them before paying. */
  policy: z.object({
    freeCancellationHours: z.number(),
    lateCancellationFee: z.number().int(),
    missedVisitFee: z.number().int(),
    validityDays: z.number().int(),
  }),
});
export type HomeQuoteDto = z.infer<typeof HomeQuoteSchema>;

// ─── Booking ────────────────────────────────────────────────────────────────

export const bookHomeVisitSchema = z
  .object({
    doctorId: objectIdSchema,
    date: dateOnlySchema,
    time: timeSchema,
    familyMemberId: objectIdSchema.optional(),
    /** A saved address of the patient's, or a new one. */
    addressId: objectIdSchema.optional(),
    address: homeAddressSchema.optional(),
    /** Where the home is (the patient's phone): a map pin for the doctor, and the distance check. */
    location: locationSchema.optional(),
    contactPhone: phoneSchema,
    symptoms: text(2000, 3),
    notes: text(1000).optional(),
    /** A home sample collection of the patient's to keep alongside (each keeps its own status). */
    homeCollectionBookingId: objectIdSchema.optional(),
    // From the booking form: the patient's details, the membership chosen, its unfinished booking.
    ...bookingFormFields,
  })
  .refine((v) => Boolean(v.addressId) !== Boolean(v.address), {
    message: 'Choose a saved address or enter one',
    path: ['address'],
  });
export type BookHomeVisitInput = z.infer<typeof bookHomeVisitSchema>;

// ─── The visit ──────────────────────────────────────────────────────────────

export const HomeVisitSchema = z.object({
  id: z.string(),
  visitNo: z.string(),
  appointmentId: z.string(),
  status: z.enum(HOME_VISIT_STATUSES),
  patient: z.object({
    id: z.string(),
    name: z.string(),
    age: z.number().int().optional(),
    gender: z.string().optional(),
  }),
  forMember: ForMemberSchema.optional(),
  contactPhone: z.string(),
  doctor: nameRefSchema,
  department: nameRefSchema,
  branch: nameRefSchema,
  date: z.string(),
  time: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  /** pending_payment: when the held time is let go. */
  holdExpiresAt: z.string().optional(),
  address: AddressSchema,
  /** One line, for the doctor and for the map. */
  fullAddress: z.string(),
  location: locationSchema.optional(),
  /** Opens Google Maps at the home (the pin, or the address). */
  mapsUrl: z.string(),
  symptoms: z.string(),
  notes: z.string().optional(),
  pricing: PricingSchema,
  paymentStatus: z.enum(HOME_VISIT_PAYMENT_STATUSES),
  /** Money so far: paid, and given back. */
  paid: z.number().int(),
  refunded: z.number().int(),
  /** Payment receipts (PDF invoices), newest last. */
  invoices: z.array(z.object({ paymentId: z.string(), receiptNo: z.string().optional() })),
  /** The patient only, until the doctor is in: the code to tell the doctor at the door. */
  verificationCode: z.string().optional(),
  codeVerified: z.boolean(),
  routeNote: z.string().optional(),
  confirmedAt: z.string().optional(),
  onTheWayAt: z.string().optional(),
  reachedAt: z.string().optional(),
  completedAt: z.string().optional(),
  miss: z
    .object({ by: z.enum(MISSED_BY), reason: z.string(), at: z.string(), validUntil: z.string() })
    .optional(),
  cancellation: z
    .object({
      by: z.enum(['patient', 'doctor', 'staff', 'system']),
      reason: z.string(),
      fee: z.number().int(),
      feeReason: z.enum(FEE_REASONS).optional(),
      refund: z.number().int(),
      at: z.string(),
    })
    .optional(),
  rescheduleCount: z.number().int(),
  /** The patient: what they can do now, and exactly what cancelling gives back. */
  terms: z
    .object({
      canCancel: z.boolean(),
      cancelRefund: z.number().int(),
      cancelFee: z.number().int(),
      cancelFeeReason: z.enum(FEE_REASONS).optional(),
      canReschedule: z.boolean(),
      rescheduleFree: z.boolean(),
      reschedulesLeft: z.number().int(),
      rescheduleUntil: z.string().optional(),
    })
    .optional(),
  /** Staff and the doctor: the next steps they may take. */
  actions: z
    .object({
      confirm: z.boolean(),
      onTheWay: z.boolean(),
      reached: z.boolean(),
      complete: z.boolean(),
      missed: z.boolean(),
      cancel: z.boolean(),
      reschedule: z.boolean(),
      /** The visit's doctor: write or change the prescription now (at the door, or within the edit window after). */
      prescribe: z.boolean(),
    })
    .optional(),
  /** Done: the last moment its doctor can still write or change the prescription. */
  prescriptionEditableUntil: z.string().optional(),
  /** The prescription is written on the visit (the same as for a clinic visit). */
  hasPrescription: z.boolean(),
  followUpDate: z.string().optional(),
  /** The patient's rating of the visit, once given: for the hospital, never published. */
  feedback: z.object({ rating: z.number().int(), comment: z.string().optional(), at: z.string() }).optional(),
  homeCollection: z
    .object({
      id: z.string(),
      bookingNo: z.string(),
      status: z.string(),
      date: z.string(),
      slotStart: z.string(),
      slotEnd: z.string(),
    })
    .optional(),
  timeline: z.array(
    z.object({ at: z.string(), type: z.string(), by: z.string(), note: z.string().optional() }),
  ),
  createdAt: z.string(),
});
export type HomeVisitDto = z.infer<typeof HomeVisitSchema>;

export const myHomeVisitsQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(['upcoming', 'past']).default('upcoming'),
});
export type MyHomeVisitsQuery = z.infer<typeof myHomeVisitsQuerySchema>;

export const listHomeVisitsQuerySchema = paginationQuerySchema.extend({
  date: dateOnlySchema.optional(),
  status: z.enum(HOME_VISIT_STATUSES).optional(),
  /** open: still to happen or under way (missed ones still valid, and done ones within the prescription window). */
  view: z.enum(['open', 'all']).default('open'),
  doctorId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
});
export type ListHomeVisitsQuery = z.infer<typeof listHomeVisitsQuerySchema>;

export const cancelHomeVisitSchema = z.object({ reason: text(300).optional() });
export type CancelHomeVisitInput = z.infer<typeof cancelHomeVisitSchema>;

export const rescheduleHomeVisitSchema = z.object({ date: dateOnlySchema, time: timeSchema });
export type RescheduleHomeVisitInput = z.infer<typeof rescheduleHomeVisitSchema>;

export const confirmHomeVisitSchema = z.object({ routeNote: text(500).optional() });
export type ConfirmHomeVisitInput = z.infer<typeof confirmHomeVisitSchema>;

export const reachedSchema = z
  .object({
    /** The 4-digit code the patient reads out at the door. */
    code: z
      .string()
      .regex(/^\d{4}$/, 'Enter the 4-digit code')
      .optional(),
    /** Staff (manage) only: let the doctor in without the code, saying why. */
    overrideReason: text(300, 5).optional(),
  })
  .refine((v) => Boolean(v.code) !== Boolean(v.overrideReason), {
    message: 'Enter the code the patient reads out',
    path: ['code'],
  });
export type ReachedInput = z.infer<typeof reachedSchema>;

export const missedSchema = z.object({
  /** patient: not home or turned the doctor away · hospital: the doctor couldn't come, a schedule change. */
  by: z.enum(MISSED_BY),
  reason: text(300, 3),
});
export type MissedInput = z.infer<typeof missedSchema>;

export const linkCollectionSchema = z.object({ bookingId: objectIdSchema });
export type LinkCollectionInput = z.infer<typeof linkCollectionSchema>;

// ─── Settings ───────────────────────────────────────────────────────────────

const areaInput = z.object({
  pincode: pincodeSchema,
  area: titleSchema(2, 80),
  branchId: objectIdSchema,
  /** null: the hospital's default fee. */
  fee: amountSchema.nullable().default(null),
  isActive: z.boolean().default(true),
});

export const HomeVisitSettingsSchema = HomeVisitConfigSchema.extend({
  areas: z.array(
    z.object({
      pincode: z.string(),
      area: z.string(),
      branchId: z.string(),
      branchName: z.string(),
      fee: z.number().int().nullable(),
      isActive: z.boolean(),
    }),
  ),
  radii: z.array(z.object({ branchId: z.string(), branchName: z.string(), km: z.number() })),
  autoMissAfterMinutes: z.number().int(),
  updatedAt: z.string().optional(),
});
export type HomeVisitSettingsDto = z.infer<typeof HomeVisitSettingsSchema>;

export const updateHomeVisitSettingsSchema = z
  .object({
    enabled: z.boolean(),
    defaultFee: amountSchema,
    areas: z
      .array(areaInput)
      .max(2000)
      // A PIN code may be served by several branches (the patient sees all their doctors), once each.
      .refine(
        (a) => new Set(a.map((x) => `${x.pincode}:${x.branchId}`)).size === a.length,
        'Each PIN code can be listed once per branch',
      ),
    radii: z
      .array(z.object({ branchId: objectIdSchema, km: z.number().min(0).max(100) }))
      .max(50)
      .refine((r) => new Set(r.map((x) => x.branchId)).size === r.length, 'One radius per branch'),
    visitMinutes: z.number().int().min(10).max(180),
    travelBufferMinutes: z.number().int().min(0).max(180),
    minNoticeHours: z.number().min(0).max(72),
    maxDaysAhead: z.number().int().min(1).max(60),
    freeCancellationHours: z.number().min(0).max(72),
    lateCancellationFee: amountSchema,
    missedVisitFee: amountSchema,
    validityDays: z.number().int().min(0).max(30),
    rescheduleCutoffHours: z.number().min(0).max(72),
    maxReschedules: z.number().int().min(0).max(10),
    autoMissAfterMinutes: z
      .number()
      .int()
      .min(15)
      .max(24 * 60),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateHomeVisitSettingsInput = z.infer<typeof updateHomeVisitSettingsSchema>;
