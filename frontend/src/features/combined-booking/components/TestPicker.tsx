import { Check, Clock, Droplet, FlaskConical } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Pagination, SearchInput } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { formatTurnaround, useDiagnosticCategories, useDiagnosticTests } from '@/features/diagnostics';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { DiagnosticTest } from '@/types/api';

/** Every active test offered at a branch, to tick any number of them. */
export function TestPicker({
  branchId,
  selected,
  onToggle,
  emptyAction,
}: {
  branchId: string;
  selected: DiagnosticTest[];
  onToggle: (test: DiagnosticTest) => void;
  /** Shown when the branch offers no tests at all (e.g. "continue without tests"). */
  emptyAction?: ReactNode;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const categories = useDiagnosticCategories();
  const query = useDiagnosticTests({
    page,
    limit: 12,
    isActive: 'true',
    branchId,
    search: search || undefined,
    category: category || undefined,
  });
  const filtered = Boolean(search || category);

  return (
    <div className="space-y-3">
      <SearchInput
        value={search}
        onChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        placeholder="Search tests"
      />
      {(categories.data?.length ?? 0) > 1 && (
        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          aria-label="Category"
        >
          {['', ...(categories.data ?? [])].map((c) => (
            <button
              key={c || 'all'}
              type="button"
              aria-pressed={c === category}
              onClick={() => {
                setCategory(c);
                setPage(1);
              }}
              className={cn(
                'h-9 shrink-0 rounded-lg border px-3 text-sm font-medium whitespace-nowrap transition-colors',
                c === category
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
              )}
            >
              {c || 'All tests'}
            </button>
          ))}
        </div>
      )}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          filtered ? (
            <EmptyState title="No tests found" description="Try another search or category." />
          ) : (
            <EmptyState
              title="No lab tests at this branch"
              description="Tests can't be booked here right now."
              action={emptyAction}
            />
          )
        }
      >
        {({ items, meta }) => (
          <div className="space-y-3">
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {items.map((t) => {
                const checked = selected.some((s) => s.id === t.id);
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      aria-pressed={checked}
                      onClick={() => onToggle(t)}
                      className={cn(
                        'flex h-full w-full items-start gap-3 rounded-xl border bg-white p-3.5 text-left transition-colors',
                        checked
                          ? 'border-brand-600 bg-brand-50/50 ring-1 ring-brand-600'
                          : 'border-slate-200 hover:border-brand-300',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-lg',
                          checked ? 'bg-brand-600 text-white' : 'bg-violet-50 text-violet-700',
                        )}
                      >
                        {checked ? (
                          <Check className="size-5" aria-hidden="true" />
                        ) : (
                          <FlaskConical className="size-5" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium leading-snug text-slate-900">
                          {t.name}
                          {t.isPackage && (
                            <span className="ml-1.5 rounded-full bg-violet-100 px-1.5 py-px text-[11px] font-semibold text-violet-700">
                              Package · {t.includes?.length ?? 0} tests
                            </span>
                          )}
                        </span>
                        {t.includes && (
                          <span className="mt-0.5 block text-xs text-slate-500">
                            {t.includes.map((i) => i.name).join(', ')}
                          </span>
                        )}
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                          <span>{t.category}</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3.5" aria-hidden="true" />
                            {formatTurnaround(t.turnaroundHours)}
                          </span>
                          {t.sampleType && (
                            <span className="inline-flex items-center gap-1">
                              <Droplet className="size-3.5" aria-hidden="true" />
                              {t.sampleType}
                            </span>
                          )}
                          {t.fastingHours ? (
                            <span className="text-amber-700">{t.fastingHours} h fasting</span>
                          ) : null}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold text-slate-900">{formatCurrency(t.price)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {meta.totalPages > 1 && <Pagination meta={meta} onPageChange={setPage} noun="tests" />}
          </div>
        )}
      </QueryState>
    </div>
  );
}
