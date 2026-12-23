import { Clock, Sunrise, type LucideIcon } from 'lucide-react';

import { useSiteSettings } from '@/features/settings';
import { formatTimeOfDay } from '@/lib/format';
import type { LabOrder } from '@/types/api';

export type CollectionWindow = LabOrder['collectionWindow'];

/** Until the settings load (or on older servers): the hospital's defaults. */
const DEFAULT_HOURS = {
  opensAt: '07:00',
  closesAt: '19:00',
  fastingEndsAt: '10:00',
  validityDays: 2,
  expiryRefundPercent: 0,
};

/** The lab's hours and how long a booking stays valid, from the admin's settings. */
export function useLabHours() {
  const s = useSiteSettings().data;
  return {
    opensAt: s?.labOpensAt ?? DEFAULT_HOURS.opensAt,
    closesAt: s?.labClosesAt ?? DEFAULT_HOURS.closesAt,
    fastingEndsAt: s?.fastingWindowEndsAt ?? DEFAULT_HOURS.fastingEndsAt,
    validityDays: s?.labValidityDays ?? DEFAULT_HOURS.validityDays,
    expiryRefundPercent: s?.labExpiryRefundPercent ?? DEFAULT_HOURS.expiryRefundPercent,
  };
}

/** What a paid booking gets back if it is never used, in words (the hospital's rule). */
export const expiryRuleText = (percent: number) =>
  percent > 0
    ? `after that it expires and ${percent}% of what you paid is refunded`
    : 'after that it expires and the amount paid is not refunded';
export type LabHours = ReturnType<typeof useLabHours>;

const span = (from: string, to: string) => `${formatTimeOfDay(from)} – ${formatTimeOfDay(to)}`;

export const WINDOWS: Record<
  CollectionWindow,
  { label: string; icon: LucideIcon; times: (h: LabHours) => string }
> = {
  fasting_morning: {
    label: 'Morning, fasting',
    icon: Sunrise,
    times: (h) => span(h.opensAt, h.fastingEndsAt),
  },
  anytime: {
    label: 'Any time in lab hours',
    icon: Clock,
    times: (h) => span(h.opensAt, h.closesAt),
  },
};

/** "Morning, fasting · 7:00 AM – 10:00 AM" */
export const windowText = (w: CollectionWindow, h: LabHours) =>
  `${WINDOWS[w].label} · ${WINDOWS[w].times(h)}`;
