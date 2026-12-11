import { HOSPITAL_UTC_OFFSET_MINUTES } from '../../config/constants.js';

const OFFSET_MS = HOSPITAL_UTC_OFFSET_MINUTES * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** "2026-12-09" + "09:30" (hospital time) → the exact instant. */
export function hospitalDateTime(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - OFFSET_MS);
}

/** Start and end (exclusive) of a hospital calendar day, as instants. */
export function hospitalDayRange(date: string): { start: Date; end: Date } {
  const start = hospitalDateTime(date, '00:00');
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** Day of week (0 = Sunday) of a hospital calendar date. */
export function hospitalWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Today's date in hospital time, as "YYYY-MM-DD". */
export function hospitalToday(now = new Date()): string {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** "HH:mm" → minutes since midnight. */
export const toMinutes = (time: string) => {
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  return hh * 60 + mm;
};

/** minutes since midnight → "HH:mm". */
export const fromMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** The hospital-local "HH:mm" of an instant. */
export const hospitalTimeOf = (instant: Date) =>
  new Date(instant.getTime() + OFFSET_MS).toISOString().slice(11, 16);

/** "4 Dec 2026" in hospital time, for messages. */
export const formatHospitalDate = (instant: Date) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(instant);

/** "YYYY-MM-DD" plus n calendar days (n may be negative). */
export function addHospitalDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
