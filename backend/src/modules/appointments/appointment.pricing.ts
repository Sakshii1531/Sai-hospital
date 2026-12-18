import type { Types } from 'mongoose';

import { addHospitalDays, hospitalToday } from '../../core/time/hospital-time.js';
import { discountFor, findBenefit, membershipService, type Membership } from '../memberships/index.js';
import { settingsService, type FollowUpRule } from '../settings/index.js';
import type { Appointment } from './appointment.model.js';
import { appointmentRepository } from './appointment.repository.js';

/** An earlier visit whose follow-up gets the hospital's follow-up price. */
export interface FollowUp {
  visitId: Types.ObjectId;
  visitDate: string;
  /** The last appointment date the price is good for. */
  validUntil: string;
  rule: FollowUpRule;
}

export type PriceReason = 'standard' | 'follow_up' | 'membership_free' | 'membership_discount';

/** What an appointment will cost and why. `membershipId`: the membership whose benefit is used. */
export interface Price {
  reason: PriceReason;
  baseFee: number;
  discount: number;
  fee: number;
  membershipId?: Types.ObjectId;
}

/**
 * The earlier visit this booking would be a follow-up of (Admin › Settings › Follow-up visits):
 * the same person, with the same doctor, who advised a follow-up, within the days allowed. Each
 * visit gives one follow-up, and a visit that was itself booked at the follow-up price gives none,
 * so one paid visit can't become an endless chain. `null` when there is none or the full fee applies.
 */
export async function findFollowUp(
  { patientId, doctorId, familyMemberId }: { patientId: string; doctorId: string; familyMemberId?: string },
  today = hospitalToday(),
): Promise<FollowUp | null> {
  const rule = await settingsService.followUpRule();
  if (rule.charge === 'full') return null;
  const visit = await appointmentRepository.followUpSource({
    patientId,
    doctorId,
    familyMemberId,
    since: addHospitalDays(today, -rule.validityDays),
  });
  if (!visit) return null;
  return {
    visitId: visit._id,
    visitDate: visit.date,
    validUntil: addHospitalDays(visit.date, rule.validityDays),
    rule,
  };
}

type PricedMembership = Pick<Membership, '_id' | 'benefits' | 'freeConsultations' | 'freeConsultationsUsed'>;

/**
 * The best price for the patient: a free follow-up, then a free consultation from their membership,
 * then whichever discount is larger. A free follow-up doesn't use up a membership's free consultation.
 * `allowFreeConsultation: false`: the last one was just taken by another booking.
 */
export function choosePrice(
  baseFee: number,
  {
    membership,
    followUp,
    allowFreeConsultation = true,
  }: {
    membership: PricedMembership | null;
    followUp: Pick<FollowUp, 'rule'> | null;
    allowFreeConsultation?: boolean;
  },
): Price {
  const price = (reason: PriceReason, off: number, membershipId?: Types.ObjectId): Price => {
    // Whatever a plan or a setting says, the bill is never below zero nor above the doctor's fee.
    const discount = Math.min(Math.max(off, 0), baseFee);
    return { reason, baseFee, discount, fee: baseFee - discount, ...(membershipId && { membershipId }) };
  };
  if (baseFee === 0) return price('standard', 0);
  if (followUp?.rule.charge === 'free') return price('follow_up', baseFee);
  if (membership && allowFreeConsultation && membership.freeConsultationsUsed < membership.freeConsultations)
    return price('membership_free', baseFee, membership._id);

  const followUpDiscount =
    followUp?.rule.charge === 'discounted' ? Math.round((baseFee * followUp.rule.discountPercent) / 100) : 0;
  const memberDiscount = membership
    ? discountFor(baseFee, findBenefit(membership.benefits, 'consultation_discount'))
    : 0;
  if (followUpDiscount > 0 && followUpDiscount >= memberDiscount) return price('follow_up', followUpDiscount);
  if (memberDiscount > 0) return price('membership_discount', memberDiscount, membership!._id);
  return price('standard', 0);
}

type BookedPrice = Pick<Appointment, 'baseFee' | 'discount' | 'fee' | 'usedFreeConsultation'> &
  Partial<Pick<Appointment, 'membershipId' | 'followUpOf' | 'followUpValidUntil'>>;

/** The price of a booking for `date`, taking the membership's free consultation when it uses one. */
export async function takePrice(
  baseFee: number,
  date: string,
  { membership, followUp }: { membership: Membership | null; followUp: FollowUp | null },
): Promise<BookedPrice> {
  const applies = followUp && date <= followUp.validUntil ? followUp : null;
  let price = choosePrice(baseFee, { membership, followUp: applies });
  if (price.reason === 'membership_free' && !(await membershipService.useFreeConsultation(membership!._id)))
    price = choosePrice(baseFee, { membership, followUp: applies, allowFreeConsultation: false });
  return {
    baseFee: price.baseFee,
    discount: price.discount,
    fee: price.fee,
    usedFreeConsultation: price.reason === 'membership_free',
    ...(price.membershipId && { membershipId: price.membershipId }),
    ...(price.reason === 'follow_up' && {
      followUpOf: applies!.visitId,
      followUpValidUntil: applies!.validUntil,
    }),
  };
}
