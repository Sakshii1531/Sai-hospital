import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/features/auth';
import { consultationPrice, familyNotCovered, useActiveMembership } from '@/features/memberships';
import { formatDate } from '@/lib/format';
import type { AppointmentQuote, Doctor, QueryOf } from '@/types/api';

import { appointmentKeys, appointmentsApi } from './api';

const shortDate = (date: string) => formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

/** "Free follow-up" / "40% off your follow-up", until the last day it is good for. */
export function followUpOffer(q: AppointmentQuote | undefined) {
  if (!q?.followUp) return undefined;
  const { charge, discountPercent, validUntil } = q.followUp;
  return {
    what: charge === 'free' ? 'free' : `${discountPercent}% off`,
    until: shortDate(validUntil),
  };
}

/** Why the price is lower than the doctor's fee. */
export function priceNote(q: AppointmentQuote, planName?: string) {
  if (q.reason === 'follow_up')
    return q.fee === 0 ? 'Free follow-up visit' : `${q.followUp?.discountPercent}% follow-up discount`;
  if (q.reason === 'membership_free') return `Free with your ${planName ? `${planName} ` : ''}membership`;
  if (q.reason === 'membership_discount') return `${planName ? `${planName} ` : 'Membership '}discount`;
  return undefined;
}

/** What a booking would cost, from the server: the same rules as when it is made. */
export function useAppointmentQuote(params: QueryOf<'/appointments/quote'> | undefined) {
  return useQuery({
    queryKey: appointmentKeys.quote(params),
    queryFn: () => appointmentsApi.quote(params!),
    enabled: Boolean(params),
  });
}

/**
 * The price shown while a patient books: their follow-up price, membership benefit, or the doctor's
 * fee. `hint`: a follow-up price they would get on an earlier date than the one chosen.
 */
export function useBookingPrice(
  doctor: Pick<Doctor, 'id' | 'consultationFee'> | undefined,
  date: string,
  familyMemberId?: string,
) {
  const isPatient = useAuth().user?.role === 'patient';
  const membership = useActiveMembership();
  const quote = useAppointmentQuote(
    doctor && isPatient
      ? { doctorId: doctor.id, date, ...(familyMemberId && { familyMemberId }) }
      : undefined,
  ).data;
  if (!doctor) return undefined;
  // Membership benefits are the account holder's, not their family's: say so rather than leave
  // the patient wondering where their discount went.
  const notCovered =
    familyMemberId && doctor.consultationFee > 0 ? familyNotCovered(membership, 'consultation') : undefined;
  if (!quote)
    // Until the server answers.
    return familyMemberId
      ? { fee: doctor.consultationFee, note: undefined, hint: notCovered }
      : { ...consultationPrice(doctor.consultationFee, membership), hint: undefined };
  const offer = followUpOffer(quote);
  const followUpHint =
    offer && quote.followUp && date > quote.followUp.validUntil
      ? `Your follow-up is ${offer.what} on dates up to ${offer.until}.`
      : undefined;
  return {
    fee: quote.fee,
    note: priceNote(quote, membership?.plan.name),
    hint:
      [followUpHint, quote.reason === 'follow_up' ? undefined : notCovered].filter(Boolean).join(' ') ||
      undefined,
  };
}
