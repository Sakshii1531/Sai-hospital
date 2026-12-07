import { useId, type ComponentProps, type ReactNode } from 'react';

import { cn } from '@/lib/cn';

interface TextFieldProps extends ComponentProps<'input'> {
  label: string;
  error?: string;
  hint?: string;
  /** Decorative icon shown inside the input, on the left. */
  icon?: ReactNode;
  /** Interactive element shown inside the input, on the right (e.g. a show-password toggle). */
  endAdornment?: ReactNode;
  /** Extra content on the label row, aligned right (e.g. a "Forgot password?" link). */
  labelAction?: ReactNode;
}

/** Label + input + error/hint, wired for accessibility. Works with `register()`. */
export function TextField({
  label,
  error,
  hint,
  icon,
  endAdornment,
  labelAction,
  className,
  id,
  ...props
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const message = error ?? hint;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-[13px] font-medium text-slate-700">
          {label}
        </label>
        {labelAction}
      </div>
      <div className="group relative">
        {icon && (
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 left-0 flex w-10 items-center justify-center text-slate-400 transition-colors group-focus-within:text-brand-600 [&>svg]:size-4',
              error && 'text-red-500 group-focus-within:text-red-500',
            )}
          >
            {icon}
          </span>
        )}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          className={cn(
            'block h-10 w-full rounded-md lg:h-9 border border-slate-300 bg-white px-3 text-sm shadow-xs',
            'placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100',
            icon && 'pl-10',
            endAdornment && 'pr-11',
            className,
            // After className so an error always shows, whatever the caller's border.
            error && 'border-red-500 bg-red-50/40 focus:border-red-500 focus:ring-red-100 lg:border-red-500',
          )}
          {...props}
        />
        {endAdornment && (
          <span className="absolute inset-y-0 right-0 flex items-center pr-1">{endAdornment}</span>
        )}
      </div>
      {message && (
        <p id={messageId} className={cn('text-sm', error ? 'text-red-600' : 'text-slate-500')}>
          {message}
        </p>
      )}
    </div>
  );
}
