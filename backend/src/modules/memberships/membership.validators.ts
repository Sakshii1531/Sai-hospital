import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { nameRefSchema, objectIdSchema } from '../../core/http/schemas.js';
import { COUNTER_METHODS } from '../payments/index.js';
import { PlanBenefitSchema } from './benefits.js';

export const MEMBERSHIP_DISPLAY_STATUSES = ['pending', 'active', 'expired', 'cancelled'] as const;

export const MembershipSchema = z.object({
  id: z.string(),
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
  soldBy: z.enum(['patient', 'admin']),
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
});
export type ListMembershipsQuery = z.infer<typeof listMembershipsQuerySchema>;
