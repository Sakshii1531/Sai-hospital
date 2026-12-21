import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/cn';

/**
 * Search box that reports its value after the user pauses typing. When `value` changes to something
 * it didn't report itself (a scan, "clear filters", the Back button), the box shows that instead.
 */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  delay = 300,
  maxLength = 100,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  delay?: number;
  /** The longest search the API takes (100 for most lists). */
  maxLength?: number;
  /** E.g. a wider box inside a form (filter bars keep the narrow default). */
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [reported, setReported] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== reported) {
      setReported(value);
      setDraft(value);
    }
  }

  useEffect(() => {
    if (draft === value) return;
    const timer = setTimeout(() => {
      setReported(draft.trim());
      onChange(draft.trim());
    }, delay);
    return () => clearTimeout(timer);
  }, [draft, value, delay, onChange]);

  return (
    <label
      className={cn(
        'filter-full flex h-10 w-full items-center gap-2 rounded-md border border-slate-300 bg-white px-2.5 shadow-xs focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100 sm:w-64 lg:h-9',
        className,
      )}
    >
      <Search className="size-4 shrink-0 text-slate-500" aria-hidden="true" />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        maxLength={maxLength}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none"
      />
    </label>
  );
}
