import { Star } from 'lucide-react';

import { cn } from '@/lib/cn';

const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/** A rating out of five, to read. */
export function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5`} className="inline-flex gap-0.5">
      {WORDS.map((word, i) => (
        <Star
          key={word}
          className={cn('size-4', i < rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300')}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

/** A rating out of five, to give: radio buttons, so arrow keys work too. 0 is none yet. */
export function StarPicker({ value, onChange }: { value: number; onChange: (rating: number) => void }) {
  return (
    <fieldset>
      <legend className="sr-only">Your rating</legend>
      <div className="flex items-center">
        {WORDS.map((word, i) => (
          <label key={word} className="cursor-pointer p-1 first:-ml-1">
            <input
              type="radio"
              name="rating"
              className="peer sr-only"
              aria-label={`${i + 1}: ${word}`}
              checked={value === i + 1}
              onChange={() => onChange(i + 1)}
            />
            <Star
              className={cn(
                'size-8 rounded peer-focus-visible:outline-2 peer-focus-visible:outline-brand-500',
                i < value ? 'fill-amber-400 text-amber-400' : 'text-slate-300 hover:text-amber-300',
              )}
              aria-hidden="true"
            />
          </label>
        ))}
        <span className="ml-2 text-sm font-medium text-slate-700">{WORDS[value - 1]}</span>
      </div>
    </fieldset>
  );
}
