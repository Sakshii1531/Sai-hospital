import { formatTimeOfDay } from '@/lib/format';
import type { Doctor } from '@/types/api';

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Mon, Wed, Fri" style summary of the weekdays a doctor works (week starts Monday). */
export function workingDays(schedule: Doctor['schedule']) {
  const days = [...new Set(schedule.map((b) => b.day))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return days.length ? days.map((d) => SHORT_DAYS[d]).join(', ') : 'No hours set';
}

export const formatBlock = (b: { start: string; end: string }) =>
  `${formatTimeOfDay(b.start)} – ${formatTimeOfDay(b.end)}`;
