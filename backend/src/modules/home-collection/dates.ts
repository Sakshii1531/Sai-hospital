import { ageOn } from '../intake/index.js';

export { hospitalDateTime, hospitalToday } from '../../core/time/hospital-time.js';

/** "YYYY-MM-DD" plus n days. */
export function addDaysTo(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export { ageOn };

/** A patient's age today: from the date of birth when known, else the age they gave. */
export const ageOf = (p: { dateOfBirth?: string; age?: number }, today: string) =>
  p.dateOfBirth ? ageOn(p.dateOfBirth, today) : (p.age ?? 0);
