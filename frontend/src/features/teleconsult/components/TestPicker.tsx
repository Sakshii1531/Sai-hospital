import { CalendarCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { useDiagnosticTests } from '@/features/diagnostics';
import { useDismiss } from '@/hooks/use-dismiss';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';

/**
 * The name of a prescribed test: opening the box lists the tests the hospital does at this branch,
 * and typing narrows the list. A test picked from the list can be booked by the patient in the app;
 * any other text is fine too.
 */
export function TestPicker({
  name,
  testId,
  branchId,
  onChange,
  invalid,
  className,
}: {
  name: string;
  testId?: string;
  branchId: string;
  onChange: (test: { name: string; testId?: string }) => void;
  invalid?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [search, setSearch] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  useDismiss(box, open, setOpen);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(name.trim()), 250);
    return () => clearTimeout(timer);
  }, [name]);

  // A picked test shows the whole list again, to change it; typed text narrows it.
  const term = testId ? '' : search;
  const query = useDiagnosticTests(
    { page: 1, limit: 100, isActive: 'true', branchId, ...(term && { search: term }) },
    { enabled: open },
  );
  const options = open ? (query.data?.items ?? []) : [];
  const nothingFound = open && !query.isFetching && query.isSuccess && options.length === 0;
  const pick = (test: { id: string; name: string }) => {
    onChange({ name: test.name, testId: test.id });
    setOpen(false);
    setActive(-1);
  };

  return (
    <div ref={box} className="relative min-w-0">
      <input
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        aria-label="Test"
        aria-invalid={invalid}
        placeholder="Type a test, e.g. CBC"
        autoComplete="off"
        maxLength={150}
        value={name}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          onChange({ name: e.target.value });
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Tab') setOpen(false);
          if (!options.length) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setActive((i) => (i + step + options.length) % options.length);
          } else if (e.key === 'Enter' && options[active]) {
            e.preventDefault(); // pick it instead of sending the form
            pick(options[active]);
          } else if (e.key === 'Escape') {
            e.stopPropagation(); // closes the list, not the window around it
            setOpen(false);
          }
        }}
        className={cn(className, testId && 'pr-8')}
      />
      {testId && (
        <CalendarCheck
          className="pointer-events-none absolute top-2.5 right-2.5 size-4 text-emerald-600"
          role="img"
          aria-label="The patient can book this test in the app"
        />
      )}
      {options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Tests at this branch"
          className="absolute inset-x-0 z-20 mt-1 max-h-56 min-w-60 overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg"
        >
          <li role="presentation" className="px-3 pt-1 pb-1.5 text-xs font-medium text-slate-500">
            {term ? `Tests matching “${term}”` : 'Tests at this branch'}
          </li>
          {options.map((t, i) => (
            <li
              key={t.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(t)}
              className={cn(
                'flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-sm hover:bg-brand-50',
                i === active && 'bg-brand-50',
              )}
            >
              <span className="min-w-0">
                <span className="block truncate text-slate-900">{t.name}</span>
                <span className="text-xs text-slate-500">
                  {t.code} · {t.category}
                </span>
              </span>
              <span className="shrink-0 text-slate-600">{formatCurrency(t.price)}</span>
            </li>
          ))}
        </ul>
      )}
      {nothingFound && (
        <p className="absolute inset-x-0 z-20 mt-1 min-w-60 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-500 shadow-lg">
          {term
            ? `No test called “${term}” at this branch. You can still prescribe it as typed.`
            : 'No tests are set up at this branch yet.'}
        </p>
      )}
    </div>
  );
}
