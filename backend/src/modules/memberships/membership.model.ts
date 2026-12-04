import { Schema, model, type Types } from 'mongoose';

import type { PlanBenefit } from './benefits.js';
import { planBenefitSchema } from './membership-plan.model.js';

/**
 * pending:   created, waiting for payment
 * active:    paid; benefits apply between startsAt and endsAt (after endsAt it reads as expired)
 * cancelled: abandoned before payment, or cancelled by the hospital
 */
export const MEMBERSHIP_STATUSES = ['pending', 'active', 'cancelled'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/** A patient's purchase of a plan. Benefits are copied from the plan, so later plan edits don't change it. */
export interface Membership {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  planId: Types.ObjectId;
  name: string;
  price: number;
  validityDays: number;
  benefits: PlanBenefit[];
  /** Counted benefits, copied out of `benefits` so they can be used up atomically. */
  freeConsultations: number;
  freeConsultationsUsed: number;
  freeCheckups: number;
  freeCheckupsUsed: number;
  status: MembershipStatus;
  startsAt?: Date;
  endsAt?: Date;
  soldBy: 'patient' | 'admin';
  createdAt: Date;
  updatedAt: Date;
}

const membershipSchema = new Schema<Membership>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    planId: { type: Schema.Types.ObjectId, ref: 'MembershipPlan', required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    validityDays: { type: Number, required: true, min: 1 },
    benefits: { type: [planBenefitSchema], default: [] },
    freeConsultations: { type: Number, default: 0, min: 0 },
    freeConsultationsUsed: { type: Number, default: 0, min: 0 },
    freeCheckups: { type: Number, default: 0, min: 0 },
    freeCheckupsUsed: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: MEMBERSHIP_STATUSES, default: 'pending' },
    startsAt: { type: Date },
    endsAt: { type: Date },
    soldBy: { type: String, enum: ['patient', 'admin'], required: true },
  },
  { timestamps: true },
);

membershipSchema.index({ patientId: 1, status: 1, endsAt: -1 });
membershipSchema.index({ status: 1, createdAt: -1 });

export const MembershipModel = model<Membership>('Membership', membershipSchema);
