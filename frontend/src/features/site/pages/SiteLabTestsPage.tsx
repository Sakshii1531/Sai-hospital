import { Clock, Droplet, FlaskConical, Info, Layers, SearchX } from 'lucide-react';

import { Pagination, SearchInput } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { formatTurnaround, useDiagnosticCategories, useDiagnosticTests } from '@/features/diagnostics';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';

import { AppPromo } from '../components/AppPromo';

/** Public: the test catalogue with prices and preparation. Ordering happens in the patient app. */
export function SiteLabTestsPage() {
  const { page, get, set } = useListParams();
  const categories = useDiagnosticCategories();
  const query = useDiagnosticTests({
    page,
    limit: 12,
    search: orUndefined(get('search')),
    category: orUndefined(get('category')),
  });
  const all = [
    { value: '', label: 'All tests' },
    ...(categories.data ?? []).map((c) => ({ value: c, label: c })),
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="hidden items-center gap-2 text-sm font-semibold text-brand-600 lg:flex">
          <FlaskConical className="size-4" aria-hidden="true" />
          Diagnostics
        </p>
        <h1 className="sr-only mt-1 text-2xl lg:not-sr-only font-semibold tracking-tight text-slate-900 sm:text-3xl">
          Lab tests
        </h1>
        <p className="text-sm text-slate-600 lg:mt-1.5 lg:text-base">
          Prices, sample type, report time and how to prepare for each test.
        </p>
      </div>

      <AppPromo
        title="Order tests in the patient app"
        text="Pick your tests, choose a branch and visit date, pay online and get reports on your phone."
        to="/app/tests"
        cta="Order in the app"
      />

      <div className="space-y-3">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Search tests"
        />
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Category">
          {all.map((c) => {
            const selected = c.value === get('category');
            return (
              <button
                key={c.value || 'all'}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => set({ category: c.value || undefined })}
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors',
                  selected
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300',
                )}
              >
                {c.value === '' && <Layers className="size-4" aria-hidden="true" />}
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
            <SearchX className="size-8 text-slate-400" aria-hidden="true" />
            <p className="font-medium text-slate-800">No tests found</p>
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((t) => (
                <article
                  key={t.id}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-semibold text-slate-900">{t.name}</h2>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                        <Layers className="size-3.5" aria-hidden="true" />
                        {t.category}
                      </p>
                    </div>
                    <p className="shrink-0 text-lg font-semibold text-slate-900">{formatCurrency(t.price)}</p>
                  </div>
                  <ul className="space-y-1.5 text-sm text-slate-600">
                    <li className="flex items-center gap-2">
                      <Clock className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                      Report in {formatTurnaround(t.turnaroundHours)}
                    </li>
                    {t.sampleType && (
                      <li className="flex items-center gap-2">
                        <Droplet className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                        {t.sampleType} sample
                      </li>
                    )}
                  </ul>
                  {t.preparation && (
                    <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      {t.preparation}
                    </p>
                  )}
                </article>
              ))}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="tests" />
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}
