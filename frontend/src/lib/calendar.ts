import { addDays } from './hospital-date';

/** A whole "YYYY-MM-DD" date (not empty, half filled in, or nonsense from an old link). */
export const isDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const inRange = (date: string, min?: string, max?: string) =>
  (!min || date >= min) && (!max || date <= max);

/** The date itself, or the nearest one that can be picked. */
export const clampDate = (date: string, min?: string, max?: string) =>
  min && date < min ? min : max && date > max ? max : date;

/** The same day n months on, or that month's last day (31 Jan → 28 Feb). */
export function addMonths(date: string, months: number) {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** 0 for Sunday … 6 for Saturday. */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/**
 * The six weeks (Sunday first) that show a date's month, with its neighbours' days at the ends.
 * Always six, so a calendar keeps its height from month to month.
 */
export function monthWeeks(date: string) {
  const first = `${date.slice(0, 7)}-01`;
  const start = addDays(first, -weekdayOf(first));
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(start, week * 7 + day)),
  );
}
