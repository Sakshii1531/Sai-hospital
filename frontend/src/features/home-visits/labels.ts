import type { BadgeTone } from '@/components/ui';

import type { FeeReason, HomeVisit, HomeVisitStatus } from './api';

export const HOME_VISIT_STATUS: Record<HomeVisitStatus, { label: string; tone: BadgeTone }> = {
  pending_payment: { label: 'Awaiting payment', tone: 'warning' },
  booked: { label: 'Booked', tone: 'info' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  on_the_way: { label: 'Doctor on the way', tone: 'info' },
  reached: { label: 'Doctor reached', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  missed: { label: 'Missed', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
};

/** "Missed" says whose side it was on: the patient decides on very different terms. */
export function statusOf(v: Pick<HomeVisit, 'status' | 'miss'>) {
  if (v.status === 'missed' && v.miss?.by === 'hospital')
    return { label: 'Needs a new time', tone: 'warning' as const };
  if (v.status === 'missed') return { label: 'Missed: not at home', tone: 'warning' as const };
  return HOME_VISIT_STATUS[v.status];
}

export const FEE_REASON_LABEL: Record<FeeReason, string> = {
  late_cancellation: 'Late-cancellation fee',
  missed_visit: 'Missed-visit fee',
};

export const FEE_SOURCE_LABEL: Record<HomeVisit['pricing']['feeSource'], string> = {
  doctor: "Doctor's home-visit fee",
  area: 'Home-visit fee for your area',
  default: 'Home-visit fee',
};
