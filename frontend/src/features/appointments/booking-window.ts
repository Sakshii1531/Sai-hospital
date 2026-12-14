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

/** The days to offer: two weeks, or on to a few days past a later one that is chosen already. */
export function bookingDays(chosen: string, today = hospitalToday()) {
  const last = [addDays(today, USUAL_DAYS - 1), chosen ? addDays(chosen, 3) : ''].sort().at(-1)!;
  const days: string[] = [];
  for (let i = 0; i <= MAX_DAYS_AHEAD && addDays(today, i) <= last; i++) days.push(addDays(today, i));
  return days;
}
