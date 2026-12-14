import { Ban, CircleCheck, Clock3, Hourglass, Stethoscope, UserX, type LucideIcon } from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import type { DeskVisit } from '@/types/api';

export const VISIT_STATE: Record<DeskVisit['state'], { label: string; tone: BadgeTone; icon: LucideIcon }> = {
  expected: { label: 'Not arrived', tone: 'neutral', icon: Clock3 },
  waiting: { label: 'Waiting', tone: 'warning', icon: Hourglass },
  with_doctor: { label: 'With doctor', tone: 'info', icon: Stethoscope },
  done: { label: 'Done', tone: 'success', icon: CircleCheck },
  missed: { label: 'Did not come', tone: 'danger', icon: UserX },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: Ban },
};

export const DESK_TABS = ['arriving', 'in', 'done', 'all'] as const;
export type DeskTab = (typeof DESK_TABS)[number];

const TAB_STATES: Record<Exclude<DeskTab, 'all'>, DeskVisit['state'][]> = {
  arriving: ['expected'],
  in: ['waiting', 'with_doctor'],
  done: ['done', 'missed', 'cancelled'],
};

export const inTab = (tab: DeskTab, v: Pick<DeskVisit, 'state'>) =>
  tab === 'all' || TAB_STATES[tab].includes(v.state);

/** Whether the desk can take the fee: not for a visit that won't happen. */
export const canCollect = (v: Pick<DeskVisit, 'state' | 'payment'>) =>
  v.payment === 'unpaid' && v.state !== 'cancelled' && v.state !== 'missed';

/**
 * A complete mobile in any common spelling, as the API takes it, or null while it isn't one yet.
 * Indian numbers become their 10 digits; others keep their country code ("+14155550100").
 */
export function completeMobile(value: string) {
  const compact = value.replace(/[\s\-()]/g, '');
  return (
    /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(compact)?.[1] ??
    (/^\+(?!91)\d{11,13}$/.test(compact) ? compact : null)
  );
}
