import { formatCurrency } from '@/lib/format';
import type { Appointment } from '@/types/api';

type Priced = Pick<Appointment, 'baseFee' | 'discount' | 'fee' | 'followUpPrice' | 'freeConsultation'>;

/** Why a visit costs less than the doctor's fee (follow-up or membership), or nothing when it doesn't. */
export function feeReason(a: Priced): string | undefined {
  if (a.discount <= 0) return undefined;
  const usual = `usual fee ${formatCurrency(a.baseFee)}`;
  if (a.followUpPrice) return a.fee === 0 ? `Free follow-up · ${usual}` : `Follow-up price · ${usual}`;
  if (a.freeConsultation) return `Free consultation from membership · ${usual}`;
  return `Membership discount · ${usual}`;
}
