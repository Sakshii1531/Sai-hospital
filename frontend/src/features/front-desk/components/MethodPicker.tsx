import { Banknote, Clock3, CreditCard, Smartphone, type LucideIcon } from 'lucide-react';
import { useId } from 'react';

import { cn } from '@/lib/cn';
import type { Schemas } from '@/types/api';

export type CounterMethod = Schemas['DeskPaymentRequest']['method'];

const METHODS: Array<{ value: CounterMethod; label: string; icon: LucideIcon }> = [
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'upi', label: 'UPI', icon: Smartphone },
  { value: 'card', label: 'Card', icon: CreditCard },
];

/** How the money was taken, as big buttons; with `later`, also "not yet" (the value ""). */
export function MethodPicker({
  value,
  onChange,
  later = false,
  legend = 'Paid by',
  error,
}: {
  /** Undefined: not chosen yet. */
  value: CounterMethod | '' | undefined;
  onChange: (value: CounterMethod | '') => void;
  later?: boolean;
  error?: string;
  legend?: string;
}) {
  const name = useId();
  const options = later ? [...METHODS, { value: '' as const, label: 'Pay later', icon: Clock3 }] : METHODS;
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-slate-700">{legend}</legend>
      <div className={cn('grid gap-2', later ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3')}>
        {options.map(({ value: option, label, icon: Icon }) => (
          <label
            key={option}
            className={cn(
              'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors',
              'has-focus-visible:ring-2 has-focus-visible:ring-brand-200',
              value === option
                ? 'border-brand-600 bg-brand-50 text-brand-800'
                : 'border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50',
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 text-sm text-red-600">{error}</p>}
    </fieldset>
  );
}
