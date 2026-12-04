import { Schema, model, type Types } from 'mongoose';

import { BENEFIT_KEYS, DISCOUNT_TYPES, type PlanBenefit } from './benefits.js';

/** A paid plan patients can buy. Its benefits come from the fixed catalogue in benefits.ts. */
export interface MembershipPlan {
  _id: Types.ObjectId;
  name: string;
  price: number;
  validityDays: number;
  benefits: PlanBenefit[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const planBenefitSchema = new Schema<PlanBenefit>(
  {
    key: { type: String, enum: BENEFIT_KEYS, required: true },
    type: { type: String, enum: DISCOUNT_TYPES },
    value: { type: Number, min: 0 },
  },
  { _id: false },
);

const membershipPlanSchema = new Schema<MembershipPlan>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    price: { type: Number, required: true, min: 0 },
    validityDays: { type: Number, required: true, min: 1 },
    benefits: { type: [planBenefitSchema], default: [] },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export const MembershipPlanModel = model<MembershipPlan>('MembershipPlan', membershipPlanSchema);
