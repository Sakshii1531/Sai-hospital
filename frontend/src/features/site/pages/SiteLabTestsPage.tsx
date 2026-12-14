import { ArrowRight, Clock, Droplet, FileText, FlaskConical, House, Info, Layers, SearchX, X } from 'lucide-react';
import { Link } from 'react-router';

import { Pagination, SearchInput } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { BranchBar, useBranchPicked, useSelectedBranch } from '@/features/branches';
import { formatTurnaround, useDiagnosticCategories, useDiagnosticTests } from '@/features/diagnostics';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { DiagnosticTest } from '@/types/api';

import { AppPromo } from '../components/AppPromo';
import { BannerChip, PageBanner } from '../components/PageBanner';

/** Public: the test catalogue with prices and preparation. Ordering happens in the patient's account. */
export function SiteLabTestsPage() {
  const { page, get, set } = useListParams();
  const categories = useDiagnosticCategories();
  const selection = useSelectedBranch();
  useBranchPicked(() => set({ page: 1 }));
  const query = useDiagnosticTests(
    {
      page,
      limit: 12,
      search: orUndefined(get('search')),
      category: orUndefined(get('category')),
      branchId: orUndefined(selection.branchId),
    },
    { enabled: selection.ready },
  );
  const all = [
    { value: '', label: 'All tests' },
    ...(categories.data ?? []).map((c) => ({ value: c, label: c })),
  ];
  const filtered = Boolean(get('search') || get('category'));
  const clearFilters = () => set({ search: undefined, category: undefined });

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageBanner
        icon={FlaskConical}
        title="Lab tests"
        text="Prices, sample type, report time and how to prepare for each test."
      >
        <div className="flex flex-wrap gap-2">
          <BannerChip icon={FileText}>Reports online</BannerChip>
          <BannerChip icon={Info}>Preparation shown for each test</BannerChip>
          <BannerChip icon={House}>Home sample collection</BannerChip>
        </div>
      </PageBanner>

      {/* Search and categories */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3 [&_label]:h-10 [&_label]:w-full [&_label]:rounded-lg">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Search tests"
        />
        <div
          className="-mx-2.5 flex gap-2 overflow-x-auto px-2.5 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
          role="tablist"
          aria-label="Category"
        >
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
                  'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors',
                  selected
                    ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-brand-300 hover:bg-white',
                )}
              >
                {c.value === '' && <Layers className="size-3.5" aria-hidden="true" />}
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      <BranchBar selection={selection} className="px-1" />

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <SearchX className="size-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-semibold text-slate-900">No tests found at this branch</p>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              {filtered
                ? 'Try a different name or category, or change the branch above.'
                : 'Tests will appear here once they are added. Please check back soon or contact us.'}
            </p>
            {filtered ? (
              <button
                type="button"
                onClick={clearFilters}
                className={cn(buttonStyles({ variant: 'secondary' }), 'mt-5 rounded-lg')}
              >
                <X className="size-4" aria-hidden="true" />
                Clear filters
              </button>
            ) : (
              <Link to="/contact" className={cn(buttonStyles({ variant: 'secondary' }), 'mt-5 rounded-lg')}>
                Contact us
              </Link>
            )}
          </div>
        }
      >
        {({ items, meta }) => (
          <div className="space-y-4 sm:space-y-5">
            <div className="flex items-center justify-between gap-3">
              <p className="inline-flex items-center gap-2 text-sm text-slate-600">
                <FlaskConical className="size-4 text-brand-600" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-slate-900">{meta.total}</span> test
                  {meta.total === 1 ? '' : 's'}
                  {get('category') && <> in {get('category')}</>}
                </span>
              </p>
              {filtered && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
                >
                  <X className="size-4" aria-hidden="true" />
                  Clear filters
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
              {items.map((t) => (
                <TestCard key={t.id} test={t} />
              ))}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="tests" />
            )}
          </div>
        )}
      </QueryState>

      <AppPromo
        icon={FlaskConical}
        title="Book lab tests online"
        text="Pick your tests, choose a branch and visit date, pay online and get your reports here."
        to="/order-tests"
        cta="Book tests"
      />
      <AppPromo
        icon={House}
        title="Sample collection at home"
        text="A trained technician collects your sample at a time you pick. Reports arrive in your account."
        to="/home-collection/book"
        cta="Book home collection"
      />
    </div>
  );
}

/** One test: name, category and price; report time and sample; preparation; order link. */
function TestCard({ test: t }: { test: DiagnosticTest }) {
  return (
    <article className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <FlaskConical className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] leading-snug font-semibold text-slate-900">{t.name}</h2>
          <span className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {t.category}
          </span>
        </div>
        <p className="shrink-0 text-lg font-semibold text-slate-900 tabular-nums">
          {formatCurrency(t.price)}
        </p>
      </div>

      {t.description && <p className="mt-3 line-clamp-2 text-sm text-slate-500">{t.description}</p>}

      <ul className="mt-3 flex flex-wrap gap-2 text-xs">
        <li className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-600">
          <Clock className="size-3.5 text-brand-600" aria-hidden="true" />
          Report in {formatTurnaround(t.turnaroundHours)}
        </li>
        {t.sampleType && (
          <li className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-600">
            <Droplet className="size-3.5 text-red-500" aria-hidden="true" />
            {t.sampleType} sample
          </li>
        )}
        {t.homeCollection && (
          <li className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1.5 font-medium text-sky-700">
            <House className="size-3.5" aria-hidden="true" />
            Home collection
          </li>
        )}
      </ul>

      {t.preparation && (
        <p className="mt-3 flex gap-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">Before the test: </span>
            {t.preparation}
          </span>
        </p>
      )}

      <div className="mt-auto pt-4">
        <Link
          to="/order-tests"
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800"
        >
          Order this test
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>
    </article>
  );
}
