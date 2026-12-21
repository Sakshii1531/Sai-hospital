import { CalendarDays } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type Ref } from 'react';

import { useDismiss } from '@/hooks/use-dismiss';
import { inRange, isDate } from '@/lib/calendar';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';

import { Calendar } from './Calendar';

export interface DatePickerProps {
  label: string;
  /** "YYYY-MM-DD", or "" when nothing is picked. */
  value: string;
  onChange: (date: string) => void;
  /** When focus leaves the button and its calendar, not while moving between them. */
  onBlur?: () => void;
  min?: string;
  max?: string;
  /** Shown while nothing is picked. */
  placeholder?: string;
  /** Offer "Clear", which picks "". */
  clearable?: boolean;
  /** Offer "Today" when it can be picked. */
  withToday?: boolean;
  /** The date whose month opens while nothing is picked. */
  openAt?: string;
  /** The month and year dropdowns change the picked date too, and the calendar stays open. */
  jumpMovesDate?: boolean;
  className?: string;
  disabled?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const EDGE = 8;
/** Browsers without popovers hide the element; there the calendar is just fixed above the page. */
const canPopover = 'showPopover' in HTMLElement.prototype;

/** A date button for filter bars and table rows that opens a calendar. Forms use DateField. */
export function DatePicker({
  label,
  value,
  onChange,
  onBlur,
  min,
  max,
  placeholder = 'Any date',
  clearable = false,
  withToday = true,
  openAt,
  jumpMovesDate = false,
  className,
  disabled,
  ref,
  labelId,
  describedBy,
  invalid,
}: DatePickerProps & {
  /** The id of a visible label; without one, `label` is only spoken. */
  labelId?: string;
  describedBy?: string;
  invalid?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  useDismiss(wrapper, open, setOpen);
  const today = hospitalToday();
  const picked = isDate(value) ? value : '';
  const text = picked ? formatDate(picked) : placeholder;

  // A popover draws above everything, dialogs included, so it is never cut off by a scrolling
  // form; the price is placing it next to its button ourselves.
  useLayoutEffect(() => {
    const box = popup.current;
    if (!open || !box) return;
    if (canPopover && !box.matches(':popover-open')) box.showPopover();
    const place = () => {
      const button = wrapper.current!.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = box;
      const below = button.bottom + 4;
      const fitsBelow = below + height + EDGE <= window.innerHeight;
      const top = fitsBelow ? below : button.top - 4 - height;
      const keep = (n: number, size: number, room: number) => Math.max(EDGE, Math.min(n, room - size - EDGE));
      box.style.top = `${keep(top, height, window.innerHeight)}px`;
      box.style.left = `${keep(button.left, width, document.documentElement.clientWidth)}px`;
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    wrapper.current?.querySelector('button')?.focus({ preventScroll: true });
  };
  const pick = (date: string) => {
    close();
    if (date !== value) onChange(date);
  };
  const footerButton =
    'rounded-md px-2.5 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-500';
  const showToday = withToday && inRange(today, min, max);
  const showClear = clearable && Boolean(picked);

  return (
    <div
      ref={wrapper}
      className={cn('min-w-36', className)}
      onBlur={(e: FocusEvent) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        // No relatedTarget: a click on something without focus (or another window).
        if (e.relatedTarget) setOpen(false);
        onBlur?.();
      }}
      onKeyDown={(e) => {
        if (!open || e.key !== 'Escape') return;
        // Only the calendar: the dialog it may be in stays open.
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={labelId ? undefined : picked ? `${label}: ${text}` : label}
        aria-labelledby={labelId ? `${labelId} ${id}-text` : undefined}
        aria-describedby={describedBy}
        data-invalid={invalid || undefined}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex h-10 w-full items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 text-left text-sm shadow-xs lg:h-9',
          'focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none',
          'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500',
          invalid && 'border-red-500 bg-red-50/40 focus:border-red-500 focus:ring-red-100',
        )}
      >
        <CalendarDays className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
        <span id={`${id}-text`} className={cn('truncate', !picked && labelId && 'text-slate-400')}>
          {text}
        </span>
      </button>
      {open && (
        <div
          ref={popup}
          popover={canPopover ? 'manual' : undefined}
          role="dialog"
          aria-label={label}
          className="fixed inset-auto z-50 m-0 w-76 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl"
        >
          <Calendar
            label={label}
            value={picked}
            onChange={pick}
            min={min}
            max={max}
            openAt={openAt}
            onJump={jumpMovesDate ? onChange : undefined}
            autoFocus
          />
          {(showToday || showClear) && (
            <div className="mt-1.5 flex justify-between border-t border-slate-100 pt-1.5">
              {showToday ? (
                <button type="button" className={footerButton} onClick={() => pick(today)}>
                  Today
                </button>
              ) : (
                <span />
              )}
              {showClear && (
                <button type="button" className={footerButton} onClick={() => pick('')}>
                  Clear
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
