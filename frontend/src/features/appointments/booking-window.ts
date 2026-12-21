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

/**
 * A hospital visit booked in the app waits this long for its online payment (the server's
 * APP_BOOKING_NOTICE_MINUTES): times starting sooner are not offered, leaving time to pay.
 */
export const APP_BOOKING_NOTICE_MINUTES = 15;

/** The day of the week of a date (YYYY-MM-DD), 0 for Sunday. */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The first day from `date` on (within two months) that is one of `workDays`, or `date` itself. */
export function firstWorkDay(date: string, workDays: number[]) {
  if (!workDays.length) return date;
  let d = new Date(`${date}T00:00:00Z`);
  for (let i = 0; i < 62; i++) {
    const iso = d.toISOString().slice(0, 10);
    if (workDays.includes(weekday(iso))) return iso;
    d = new Date(d.getTime() + 86_400_000);
  }
  return date;
}
