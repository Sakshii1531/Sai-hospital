import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { Button } from '@/components/ui';
import { useDepartmentOptions } from '@/features/departments';
import { cn } from '@/lib/cn';

/** A dropdown of specialities in which one or more can be ticked. */
export function SpecialitySelect({
  value,
  onToggle,
  placeholder = 'Select speciality',
}: {
  value: string[];
  onToggle: (id: string) => void;
  /** Shown while nothing is ticked. */
  placeholder?: string;
}) {
  const specialities = useDepartmentOptions();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  if (!specialities.length)
    return <p className="text-sm text-slate-500">No specialities are open for booking yet.</p>;

  const names = specialities.filter((s) => value.includes(s.value)).map((s) => s.label);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      ref={root}
      className="relative sm:max-w-md"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) close();
      }}
      onBlur={(e) => {
        // Tabbing out of it closes it too.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`Speciality: ${names.join(', ') || placeholder}`}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex min-h-11 w-full items-center gap-2 rounded-lg border bg-white px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
          open ? 'border-brand-600 ring-1 ring-brand-600' : 'border-slate-300 hover:border-brand-300',
        )}
      >
        <span
          className={cn(
            'min-w-0 flex-1 truncate',
            names.length ? 'font-medium text-slate-900' : 'text-slate-500',
          )}
        >
          {names.join(', ') || placeholder}
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-slate-500 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={listId}
          role="group"
          aria-label="Specialities"
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          <div className="max-h-60 overflow-y-auto py-1">
            {specialities.map((s) => {
              const ticked = value.includes(s.value);
              return (
                <button
                  key={s.value}
                  type="button"
                  role="checkbox"
                  aria-checked={ticked}
                  onClick={() => onToggle(s.value)}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none',
                    ticked ? 'font-medium text-brand-800' : 'text-slate-700',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-[18px] shrink-0 items-center justify-center rounded border',
                      ticked ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white',
                    )}
                    aria-hidden="true"
                  >
                    {ticked && <Check className="size-3.5" />}
                  </span>
                  {s.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2">
            <span className="text-xs text-slate-500">
              {names.length ? `${names.length} selected` : 'Choose one or more'}
            </span>
            <Button size="sm" onClick={close}>
              Done
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
