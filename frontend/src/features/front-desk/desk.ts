import {
  Ban,
  CalendarX2,
  CircleCheck,
  Clock3,
  Hourglass,
  Stethoscope,
  TestTube,
  UserX,
  type LucideIcon,
} from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import type { DeskArrival, DeskLab, DeskPart, DeskVisit } from '@/types/api';

type StateStyle = { label: string; tone: BadgeTone; icon: LucideIcon };

export const VISIT_STATE: Record<DeskVisit['state'], StateStyle> = {
  expected: { label: 'Not arrived', tone: 'neutral', icon: Clock3 },
  waiting: { label: 'Waiting', tone: 'warning', icon: Hourglass },
  with_doctor: { label: 'With doctor', tone: 'info', icon: Stethoscope },
  done: { label: 'Done', tone: 'success', icon: CircleCheck },
  missed: { label: 'Missed', tone: 'danger', icon: UserX },
  expired: { label: 'Expired', tone: 'neutral', icon: CalendarX2 },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: Ban },
};

export const LAB_STATE: Record<DeskLab['state'], StateStyle> = {
  expected: { label: 'Not arrived', tone: 'neutral', icon: Clock3 },
  waiting: { label: 'At the lab', tone: 'warning', icon: TestTube },
  done: { label: 'Sample given', tone: 'success', icon: CircleCheck },
  expired: { label: 'Expired', tone: 'neutral', icon: CalendarX2 },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: Ban },
};

export const testCount = (n: number) => `${n} lab test${n === 1 ? '' : 's'}`;

export const DESK_TABS = ['arriving', 'in', 'done', 'all'] as const;
export type DeskTab = (typeof DESK_TABS)[number];

type Place = Pick<DeskArrival, 'state' | 'partlyDone' | 'canCheckIn'>;

/** Which list a booking is in. Half done, with nothing left to do today, counts as done. */
function tabOf(a: Place): DeskTab {
  if (a.state === 'here') return 'in';
  if (a.state === 'expected' && (a.canCheckIn || !a.partlyDone)) return 'arriving';
  return 'done';
}
export const inTab = (tab: DeskTab, a: Place) => tab === 'all' || tabOf(a) === tab;

/** The parts the desk can take money for now, with how much: none for a part that won't happen. */
export function dueParts({ visit, lab }: Pick<DeskArrival, 'visit' | 'lab'>) {
  const due: Array<{ part: DeskPart; amount: number }> = [];
  if (visit?.payment === 'unpaid' && !['cancelled', 'missed', 'expired'].includes(visit.state))
    due.push({ part: 'visit', amount: visit.fee });
  if (lab?.payment === 'unpaid' && lab.state !== 'cancelled') due.push({ part: 'lab', amount: lab.total });
  return due;
}

export const hasInvoice = (a: Pick<DeskArrival, 'visit' | 'lab'>) =>
  [a.visit, a.lab].some((part) => part?.payment === 'paid');

/** The parts checked in between two states of a booking, so "Undo" takes back only those. */
export const justCheckedIn = (before: DeskArrival, after: DeskArrival): DeskPart[] =>
  (['visit', 'lab'] as const).filter((part) => before[part]?.canCheckIn && !after[part]?.canCheckIn);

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
