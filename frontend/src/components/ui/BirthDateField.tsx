import type { Ref } from 'react';

import { isDate } from '@/lib/calendar';
import { hospitalToday } from '@/lib/hospital-date';

import { DateField } from './DateField';

const FIRST_DAY = '1900-01-01';
/** Where the calendar opens when nothing is known: nearer most birthdays than today is. */
const USUAL_AGE = 30;

/**
 * Date of birth: a calendar with month and year dropdowns, up to today. The value is
 * "YYYY-MM-DD", "" when empty, or only a year ("1990--") when the form worked that out from an
 * age; the calendar then opens on that year for the day and month to be added. Once a full date
 * is chosen, changing the month or year in the dropdowns changes it, keeping the day.
 */
export function BirthDateField({
  value,
  ...props
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** When focus leaves the whole field. */
  onBlur?: () => void;
  error?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const today = hospitalToday();
  const year = isDate(value) ? '' : (/^\d{4}/.exec(value)?.[0] ?? '');
  return (
    <DateField
      {...props}
      value={value}
      min={FIRST_DAY}
      max={today}
      openAt={`${year || Number(today.slice(0, 4)) - USUAL_AGE}-01-01`}
      placeholder={year ? `${year}: choose the day` : undefined}
      withToday={false}
      // "31 Jan 1996", then Jul and 2002: the field says 31 Jul 2002 at once.
      jumpMovesDate
      clearable
    />
  );
}
