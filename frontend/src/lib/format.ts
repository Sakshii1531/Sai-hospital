import { dateToInstant, HOSPITAL_TIME_ZONE } from './hospital-date';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export const formatCurrency = (amount: number) => inr.format(amount);

const toInstant = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? dateToInstant(value) : new Date(value);

/** Formats an ISO instant or a "YYYY-MM-DD" date in hospital time. */
export const formatDate = (
  value: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
) => new Intl.DateTimeFormat('en-IN', { timeZone: HOSPITAL_TIME_ZONE, ...options }).format(toInstant(value));

/** "09:30" → "9:30 am" */
export function formatTimeOfDay(time: string) {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** An ISO instant as a clock time in the same style: "9:30 AM" in hospital time. */
export const clockTime = (iso: string) =>
  formatTimeOfDay(formatDate(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));

/** "15 min": how long a booked slot lasts. */
export const slotLength = (slot: { startsAt: string; endsAt: string }) =>
  `${Math.round((Date.parse(slot.endsAt) - Date.parse(slot.startsAt)) / 60_000)} min`;

export const initials = (name: string) =>
  name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** "9876543210" → "+91 98765 43210"; outside India the country code is already there. */
export function formatMobile(mobile: string) {
  const full = mobile.startsWith('+') ? mobile : `+91${mobile}`;
  return `${full.slice(0, -10)} ${full.slice(-10, -5)} ${full.slice(-5)}`;
}

/**
 * How to reach a person, for the line under their name: their email, else their phone (patients
 * who sign in by mobile may have no email).
 */
export const contactLine = (p: { email?: string; phone?: string; mobile?: string }) =>
  p.email || p.phone || (p.mobile ? formatMobile(p.mobile) : '');

/** "Mon, 14 Dec 2026, 9:20 am" */
export const formatMoment = (iso: string) =>
  formatDate(iso, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** The link that calls a number. */
export const telLink = (phone: string) => `tel:${phone.replace(/[\s-]/g, '')}`;
