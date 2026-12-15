import { cn } from '@/lib/cn';

import { useLabHours, WINDOWS, windowText, type CollectionWindow } from '../collection-window';

export type { CollectionWindow } from '../collection-window';

/** A small chip with the window, for lists and cards. */
export function CollectionWindowTag({ value, className }: { value: CollectionWindow; className?: string }) {
  const hours = useLabHours();
  if (!WINDOWS[value]) return null; // an older server sends none
  const { icon: Icon } = WINDOWS[value];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1',
        value === 'fasting_morning'
          ? 'bg-amber-50 text-amber-800 ring-amber-200/70'
          : 'bg-slate-50 text-slate-700 ring-slate-200',
        className,
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden="true" />
      {windowText(value, hours)}
    </span>
  );
}

/**
 * When in the day the patient comes for the sample: the early fasting window, or any time the lab
 * is open. Fasting tests suggest the morning; the patient can still choose.
 */
export function CollectionWindowPicker({
  value,
  onChange,
  needsFasting,
}: {
  value: CollectionWindow;
  onChange: (value: CollectionWindow) => void;
  needsFasting: boolean;
}) {
  const hours = useLabHours();
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">When will you come?</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(Object.keys(WINDOWS) as CollectionWindow[]).map((w) => {
          const { label, icon: Icon, times } = WINDOWS[w];
          const checked = value === w;
          return (
            <label
              key={w}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors',
                checked
                  ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500'
                  : 'border-slate-200 hover:border-slate-300',
              )}
            >
              <input
                type="radio"
                name="collection-window"
                className="sr-only"
                checked={checked}
                onChange={() => onChange(w)}
              />
              <Icon
                className={cn('mt-0.5 size-5 shrink-0', checked ? 'text-brand-700' : 'text-slate-400')}
                aria-hidden="true"
              />
              <span>
                <span className="block font-medium text-slate-900">{label}</span>
                <span className="block text-slate-600">{times(hours)}</span>
                {w === 'fasting_morning' && needsFasting && (
                  <span className="mt-1 block text-xs text-amber-800">Recommended: a test needs fasting</span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">
        No fixed time slot: come any time in the window. Can't make it that day? Your booking stays valid for{' '}
        {hours.validityDays} more day{hours.validityDays === 1 ? '' : 's'}.
      </p>
    </fieldset>
  );
}
