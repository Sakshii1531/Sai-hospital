/** Countries patients can sign in from: those whose mobiles have 10 digits (as the server accepts). */
export const COUNTRIES = [
  { iso: 'IN', name: 'India', code: '91' },
  { iso: 'BD', name: 'Bangladesh', code: '880' },
  { iso: 'CA', name: 'Canada', code: '1' },
  { iso: 'CO', name: 'Colombia', code: '57' },
  { iso: 'EG', name: 'Egypt', code: '20' },
  { iso: 'IR', name: 'Iran', code: '98' },
  { iso: 'IT', name: 'Italy', code: '39' },
  { iso: 'JP', name: 'Japan', code: '81' },
  { iso: 'MX', name: 'Mexico', code: '52' },
  { iso: 'NP', name: 'Nepal', code: '977' },
  { iso: 'NG', name: 'Nigeria', code: '234' },
  { iso: 'PK', name: 'Pakistan', code: '92' },
  { iso: 'PH', name: 'Philippines', code: '63' },
  { iso: 'RU', name: 'Russia', code: '7' },
  { iso: 'TR', name: 'Turkey', code: '90' },
  { iso: 'GB', name: 'United Kingdom', code: '44' },
  { iso: 'US', name: 'United States', code: '1' },
] as const;

export const countryOf = (iso: string) => COUNTRIES.find((c) => c.iso === iso) ?? COUNTRIES[0];

/**
 * Keeps only digits, 10 at most. A pasted or auto-filled number may carry the country code or a
 * leading 0: those are dropped.
 */
export function tenDigits(value: string, code: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.length === code.length + 10 && digits.startsWith(code)) return digits.slice(code.length);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}

/** What the server takes: the 10 digits for India, with the country code for the others. */
export const toApiMobile = (iso: string, digits: string) =>
  iso === 'IN' ? digits : `+${countryOf(iso).code}${digits}`;
