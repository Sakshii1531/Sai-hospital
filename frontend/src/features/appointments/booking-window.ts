import { clampDate } from '@/lib/calendar';
import { addDays, hospitalToday } from '@/lib/hospital-date';

/** Days usually offered to patients, and the furthest the API takes. */
const USUAL_DAYS = 14;
const MAX_DAYS_AHEAD = 60;

/** A date from a link if it can be booked, else today. */
export function bookableDate(date: string | null, today = hospitalToday()) {
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today && date <= addDays(today, MAX_DAYS_AHEAD)
    ? date
    : today;
}

/** The last day to offer: two weeks on, or a few days past a later one that is chosen already. */
export function lastBookingDay(chosen: string, today = hospitalToday()) {
  const last = [addDays(today, USUAL_DAYS - 1), chosen ? addDays(chosen, 3) : ''].sort().at(-1)!;
  return clampDate(last, today, addDays(today, MAX_DAYS_AHEAD));
}
