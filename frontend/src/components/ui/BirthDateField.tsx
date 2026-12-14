import { useId, type FocusEvent, type Ref } from 'react';

import { cn } from '@/lib/cn';
import { hospitalToday } from '@/lib/hospital-date';

import { controlClass } from './control-styles';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FIRST_YEAR = 1900;
const pad = (n: number) => String(n).padStart(2, '0');

/** How many days to offer: 31 until a month is picked; 29 in February until the year is known. */
const daysIn = (year: string, month: string) =>
  month ? new Date(Date.UTC(Number(year) || 2000, Number(month), 0)).getUTCDate() : 31;

/**
 * Date of birth as Day / Month / Year dropdowns: quicker than a calendar that opens on today and
 * has to be scrolled back for decades. The value is "YYYY-MM-DD", "" when empty, and something
 * incomplete like "1990-05-" in between, which the `birthDate` schema asks to be completed.
 */
export function BirthDateField({
  label,
  value,
  onChange,
  onBlur,
  error,
  autoComplete = false,
  ref,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** When focus leaves the whole field, not while moving between its dropdowns. */
  onBlur?: () => void;
  error?: string;
  /** Let the browser fill in the user's own birthday. */
  autoComplete?: boolean;
  ref?: Ref<HTMLSelectElement>;
}) {
  const id = useId();
  const [year = '', month = '', day = ''] = value.split('-');
  const thisYear = Number(hospitalToday().slice(0, 4));

  const change = (next: { year?: string; month?: string; day?: string }) => {
    const y = next.year ?? year;
    const m = next.month ?? month;
    let d = next.day ?? day;
    // 31 Jan changed to February: the day has to be picked again, not silently moved.
    if (Number(d) > daysIn(y, m)) d = '';
    onChange(y || m || d ? `${y}-${m}-${d}` : '');
  };

  const part = (
    name: 'day' | 'month' | 'year',
    current: string,
    options: Array<{ value: string; label: string }>,
  ) => (
    <select
      ref={name === 'day' ? ref : undefined}
      aria-label={name.charAt(0).toUpperCase() + name.slice(1)}
      autoComplete={autoComplete ? `bday-${name}` : 'off'}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      value={current}
      onChange={(e) => change({ [name]: e.target.value })}
      className={cn(controlClass(error), 'h-10 px-2 lg:h-9', !current && 'text-slate-400')}
    >
      <option value="">{name.charAt(0).toUpperCase() + name.slice(1)}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value} className="text-slate-900">
          {o.label}
        </option>
      ))}
    </select>
  );

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      className="min-w-0 space-y-1.5"
      onBlur={(e: FocusEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onBlur?.();
      }}
    >
      <p id={`${id}-label`} className="text-[13px] font-medium text-slate-700">
        {label}
      </p>
      <div className="grid grid-cols-[1fr_1.1fr_1.2fr] gap-2">
        {part(
          'day',
          day,
          Array.from({ length: daysIn(year, month) }, (_, i) => ({
            value: pad(i + 1),
            label: String(i + 1),
          })),
        )}
        {part(
          'month',
          month,
          MONTHS.map((text, i) => ({ value: pad(i + 1), label: text })),
        )}
        {part(
          'year',
          year,
          Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => {
            const y = String(thisYear - i);
            return { value: y, label: y };
          }),
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
