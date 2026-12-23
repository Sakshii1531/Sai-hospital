import { hospitalWeekday, toMinutes } from '../../core/time/hospital-time.js';
import type { HomeCollectionSettings, SlotWindow } from './settings.model.js';
import type { Technician } from './technician.model.js';

type DayRules = Pick<HomeCollectionSettings, 'enabled' | 'holidays' | 'workingDays'>;

/** Why no collections happen on a date, or null when they do. */
export function closedReason(settings: DayRules, date: string): string | null {
  if (!settings.enabled) return 'Home sample collection is paused';
  const holiday = settings.holidays.find((h) => h.date === date);
  if (holiday) return `Hospital holiday${holiday.reason ? `: ${holiday.reason}` : ''}`;
  if (!settings.workingDays.includes(hospitalWeekday(date))) return 'No collections on this day';
  return null;
}

/** Whether a technician works the whole window on that date (on duty and not on leave). */
export function technicianWorks(
  tech: Pick<Technician, 'isActive' | 'schedule' | 'leaves'>,
  date: string,
  slot: SlotWindow,
) {
  if (!tech.isActive || tech.leaves.some((l) => l.date === date)) return false;
  const day = hospitalWeekday(date);
  const [start, end] = [toMinutes(slot.start), toMinutes(slot.end)];
  return tech.schedule.some((h) => h.day === day && toMinutes(h.start) <= start && toMinutes(h.end) >= end);
}

/** Windows must be in order, not overlap, and each end after it starts. */
export function slotsProblem(slots: SlotWindow[]): string | null {
  const sorted = [...slots].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  for (const [i, s] of sorted.entries()) {
    if (toMinutes(s.end) <= toMinutes(s.start)) return `The ${s.start} window must end after it starts`;
    const next = sorted[i + 1];
    if (next && toMinutes(next.start) < toMinutes(s.end))
      return `The ${s.start} and ${next.start} windows overlap`;
  }
  return null;
}
