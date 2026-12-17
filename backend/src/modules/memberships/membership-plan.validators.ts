import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  amountSchema,
  isActiveQuerySchema,
  searchQuerySchema,
  titleSchema,
} from '../../core/http/schemas.js';
import { benefitsInputSchema, PlanBenefitSchema } from './benefits.js';

export const MembershipPlanSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number().int(),
  validityDays: z.number().int(),
  benefits: z.array(PlanBenefitSchema),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MembershipPlanDto = z.infer<typeof MembershipPlanSchema>;

const planFields = z.object({
  name: titleSchema(2, 60),
  price: amountSchema,
  validityDays: z.number().int().min(1).max(3650),
  benefits: benefitsInputSchema,
});
export const createMembershipPlanSchema = planFields;
export type CreateMembershipPlanInput = z.infer<typeof createMembershipPlanSchema>;

export const updateMembershipPlanSchema = planFields
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateMembershipPlanInput = z.infer<typeof updateMembershipPlanSchema>;

export const listMembershipPlansQuerySchema = paginationQuerySchema.extend({
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
});
export type ListMembershipPlansQuery = z.infer<typeof listMembershipPlansQuerySchema>;
