import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { nameRefSchema, objectIdSchema } from '../../core/http/schemas.js';
import { COUNTER_METHODS } from '../payments/index.js';
import { PlanBenefitSchema } from './benefits.js';

/** `upcoming`: a renewal, paid, that starts when the current membership ends. */
export const MEMBERSHIP_DISPLAY_STATUSES = ['pending', 'upcoming', 'active', 'expired', 'cancelled'] as const;

export const MembershipSchema = z.object({
  id: z.string(),
  /** The member's ID, shown on their card. Set once a membership is paid. */
  memberNo: z.string().optional(),
  /** The patient: email ("" if none), and their phone when known. */
  patient: z.object({ id: z.string(), name: z.string(), email: z.string(), phone: z.string().optional() }),
  plan: nameRefSchema,
  price: z.number().int(),
  validityDays: z.number().int(),
  benefits: z.array(PlanBenefitSchema),
  freeConsultations: z.number().int(),
  freeConsultationsLeft: z.number().int(),
  freeCheckups: z.number().int(),
  freeCheckupsLeft: z.number().int(),
  status: z.enum(MEMBERSHIP_DISPLAY_STATUSES),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  /** A renewal: the membership it follows. */
  renewalOf: z.string().optional(),
  soldBy: z.enum(['patient', 'admin']),
  cancelledAt: z.string().optional(),
  cancelReason: z.string().optional(),
  /** Given back when the hospital cancelled it. */
  refundAmount: z.number().int().optional(),
  createdAt: z.string(),
});
export type MembershipDto = z.infer<typeof MembershipSchema>;

export const purchaseMembershipSchema = z.object({ planId: objectIdSchema });
export type PurchaseMembershipInput = z.infer<typeof purchaseMembershipSchema>;

/** Front desk sells a plan and takes the payment in one step. */
export const sellMembershipSchema = z.object({
  patientId: objectIdSchema,
  planId: objectIdSchema,
  method: z.enum(COUNTER_METHODS),
  note: z.string().trim().max(300).optional(),
});
export type SellMembershipInput = z.infer<typeof sellMembershipSchema>;

export const listMembershipsQuerySchema = paginationQuerySchema.extend({
  patientId: objectIdSchema.optional(),
  planId: objectIdSchema.optional(),
  status: z.enum(MEMBERSHIP_DISPLAY_STATUSES).optional(),
  /** A member ID, as on the card (any case). */
  memberNo: z.string().trim().min(1).max(40).optional(),
});
export type ListMembershipsQuery = z.infer<typeof listMembershipsQuerySchema>;

export const MembershipUsageSchema = z.object({
  label: z.string(),
  count: z.number().int(),
  saved: z.number().int(),
});

/** What staff see before cancelling: the membership, the benefits already used, and the money. */
export const MembershipDetailsSchema = z.object({
  membership: MembershipSchema,
  /** Bookings that used the membership, by kind. */
  usage: z.array(MembershipUsageSchema),
  freeConsultationsUsed: z.number().int(),
  freeCheckupsUsed: z.number().int(),
  /** Rupees the membership has taken off bookings so far. */
  totalSaved: z.number().int(),
  /** Paid for it, less anything already given back. */
  refundable: z.number().int(),
  /** A starting point for the refund: what was paid less what it saved (staff decide). */
  suggestedRefund: z.number().int(),
});
export type MembershipDetailsDto = z.infer<typeof MembershipDetailsSchema>;

/** A member ID as printed on the card and in its QR link (any case; spaces ignored). */
export const memberNoSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/\s+/g, '').toUpperCase())
  .pipe(z.string().regex(/^MEM-[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'Not a member ID'));
export const memberNoParamsSchema = z.object({ memberNo: memberNoSchema });
export type MemberNoParams = z.infer<typeof memberNoParamsSchema>;

/**
 * On a booking or its quote: the member ID whose benefits to use (it must be the patient's own,
 * valid one), or "none" to pay without it. Left out: their membership applies by itself.
 */
export const membershipChoiceSchema = z.union([z.literal('none'), memberNoSchema]);
export type MembershipChoice = z.infer<typeof membershipChoiceSchema>;

/** The booking form's "Are you a member?" check, for the signed-in patient. */
export const checkMembershipSchema = z.object({
  memberNo: memberNoSchema,
  /** Booking for a family member: the account holder's benefits don't cover them. */
  forFamily: z.boolean().optional(),
});
export type CheckMembershipInput = z.infer<typeof checkMembershipSchema>;

export const MembershipCheckSchema = z.object({
  memberNo: z.string(),
  valid: z.boolean(),
  /** Why it can't be used for this booking. */
  reason: z.enum(['not_found', 'mismatch', 'expired', 'cancelled', 'upcoming', 'family']).optional(),
  /** The same in words, for the patient. */
  message: z.string(),
  plan: z.string().optional(),
  validUntil: z.string().optional(),
});
export type MembershipCheckDto = z.infer<typeof MembershipCheckSchema>;

/**
 * What anyone who scans a membership card sees: whether it is valid, its tier and dates. Nothing
 * about the person (no name, phone, email) and nothing about what they used.
 */
export const MemberVerificationSchema = z.object({
  memberNo: z.string(),
  status: z.enum(['active', 'upcoming', 'expired', 'cancelled']),
  /** The tier, e.g. "Gold". */
  plan: z.string(),
  validFrom: z.string().optional(),
  validUntil: z.string().optional(),
  /** Already renewed: the paid renewal runs until this date. */
  renewedUntil: z.string().optional(),
});
export type MemberVerificationDto = z.infer<typeof MemberVerificationSchema>;

export const cancelMembershipSchema = z.object({
  reason: z.string().trim().min(3, 'Say why it is cancelled').max(300),
  /** Rupees to give back: 0 keeps the whole price. At most what was paid. */
  refundAmount: z.number().int().min(0),
});
export type CancelMembershipInput = z.infer<typeof cancelMembershipSchema>;
