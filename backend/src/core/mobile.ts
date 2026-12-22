/**
 * Patients' mobile numbers. Indian ones are stored as their 10 digits ("9876543210"); others with
 * their country code ("+14155550100"), so the same 10 digits in two countries are two accounts.
 */

/** Countries other than India patients can sign in from: those whose mobiles have 10 digits. */
export const FOREIGN_COUNTRY_CODES = [
  '1',
  '7',
  '20',
  '39',
  '44',
  '52',
  '57',
  '63',
  '81',
  '90',
  '92',
  '98',
  '234',
  '880',
  '977',
];

const FOREIGN = new RegExp(`^\\+(?:${FOREIGN_COUNTRY_CODES.join('|')})[1-9]\\d{9}$`);
const INDIAN = /^(?:\+91|91|0)?([6-9]\d{9})$/;

/** The stored form of a number in any common spelling, or null if it isn't a valid one. */
export function parseMobile(value: string): string | null {
  const compact = value.replace(/[\s\-()]/g, '');
  return INDIAN.exec(compact)?.[1] ?? (FOREIGN.test(compact) ? compact : null);
}

/** "9876543210" → "+919876543210" */
export const e164Mobile = (mobile: string) => (mobile.startsWith('+') ? mobile : `+91${mobile}`);

/** "9876543210" → "+91 98765 43210" */
export function displayMobile(mobile: string) {
  const full = e164Mobile(mobile);
  return `${full.slice(0, -10)} ${full.slice(-10, -5)} ${full.slice(-5)}`;
}
