export { hospitalDateTime, hospitalToday } from '../../core/time/hospital-time.js';

/** "YYYY-MM-DD" plus n days. */
export function addDaysTo(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole years between a birth date and today (hospital time). */
export function ageOn(dateOfBirth: string, today: string) {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  return Math.max(ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0), 0);
}
