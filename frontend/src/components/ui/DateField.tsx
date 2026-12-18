import { useId } from 'react';

import { cn } from '@/lib/cn';

import { DatePicker, type DatePickerProps } from './DatePicker';

/**
 * Label + date button + error/hint, for forms. With react-hook-form, use it in a `Controller`:
 * it has a value, not an input to `register()`.
 */
export function DateField({
  error,
  hint,
  placeholder = 'Choose a date',
  className,
  ...props
}: DatePickerProps & { error?: string; hint?: string }) {
  const id = useId();
  const message = error ?? hint;
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <span id={`${id}-label`} className="block text-[13px] font-medium text-slate-700">
        {props.label}
      </span>
      <DatePicker
        {...props}
        placeholder={placeholder}
        className="min-w-0"
        labelId={`${id}-label`}
        describedBy={message ? `${id}-message` : undefined}
        invalid={Boolean(error)}
      />
      {message && (
        <p id={`${id}-message`} className={cn('text-sm', error ? 'text-red-600' : 'text-slate-500')}>
          {message}
        </p>
      )}
    </div>
  );
}
