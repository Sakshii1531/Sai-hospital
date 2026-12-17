import { Schema, model, type Types } from 'mongoose';

import type { PlanBenefit } from './benefits.js';
import { planBenefitSchema } from './membership-plan.model.js';

/**
 * pending:   created, waiting for payment
 * active:    paid; benefits apply between startsAt and endsAt. A renewal bought early is active
 *            with a startsAt in the future ("upcoming") until the current one ends.
 * expired:   past endsAt (set by the sweep; reads also treat an active one past endsAt as expired)
 * cancelled: abandoned before payment, or cancelled by the hospital (with any refund in refundAmount)
 */
export const MEMBERSHIP_STATUSES = ['pending', 'active', 'expired', 'cancelled'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/** A patient's purchase of a plan. Benefits are copied from the plan, so later plan edits don't change it. */
export interface Membership {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  planId: Types.ObjectId;
  /**
   * The member's ID, printed on their card: given at the first paid membership and kept by every
   * later one of the same patient (renewals included), so a member keeps one number.
   */
  memberNo?: string;
  /** Bought while another membership was running: it starts when that one ends. */
  renewalOf?: Types.ObjectId;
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
  /** When each message was sent, so the sweep sends each one once. */
  reminders?: { expiringAt?: Date; expiredAt?: Date };
  /** Set when the hospital cancels a paid membership. */
  cancelledAt?: Date;
  cancelledBy?: Types.ObjectId;
  cancelReason?: string;
  /** What the hospital gives back on cancelling (rupees); the rest of the price is kept. */
  refundAmount?: number;
  createdAt: Date;
  updatedAt: Date;
}

const membershipSchema = new Schema<Membership>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    planId: { type: Schema.Types.ObjectId, ref: 'MembershipPlan', required: true },
    memberNo: { type: String },
    renewalOf: { type: Schema.Types.ObjectId, ref: 'Membership' },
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
    reminders: {
      type: new Schema({ expiringAt: Date, expiredAt: Date }, { _id: false }),
      default: undefined,
    },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelReason: { type: String, trim: true },
    refundAmount: { type: Number, min: 0 },
  },
  { timestamps: true },
);

membershipSchema.index({ patientId: 1, status: 1, endsAt: -1 });
membershipSchema.index({ status: 1, createdAt: -1 });
membershipSchema.index({ status: 1, endsAt: 1 });
// One number per member: other patients never share it (a patient's memberships all carry theirs).
membershipSchema.index({ memberNo: 1 });

export const MembershipModel = model<Membership>('Membership', membershipSchema);
