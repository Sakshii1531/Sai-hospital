/** All dates shown and picked in the UI are in hospital time (IST), wherever the user is. */
export const HOSPITAL_TIME_ZONE = 'Asia/Kolkata';

/** Today's date in hospital time, "YYYY-MM-DD". */
export const hospitalToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: HOSPITAL_TIME_ZONE }).format(new Date());

/** "YYYY-MM-DD" plus n days. */
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Noon IST on that date: a safe instant for formatting a calendar date. */
export const dateToInstant = (date: string) => new Date(`${date}T12:00:00+05:30`);
