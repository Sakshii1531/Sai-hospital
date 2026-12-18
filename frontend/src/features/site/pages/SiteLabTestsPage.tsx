import { FileText, FlaskConical, House, Info, Layers, RotateCcw, SearchX } from 'lucide-react';
import { Link } from 'react-router';

import { Pagination, SearchInput } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Button, buttonStyles, SelectField } from '@/components/ui';
import { BranchBar, useBranchPicked, useSelectedBranch } from '@/features/branches';
import { useDiagnosticCategories, useDiagnosticTests } from '@/features/diagnostics';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';

import { AppPromo } from '../components/AppPromo';
import { TestCard } from '../components/TestCard';
import { BannerChip, PageBanner } from '../components/PageBanner';

// '' (the first choice of each) is left out of the address.
const MODES = [
  { value: '', label: 'All modes' },
  { value: 'lab', label: 'Hospital lab' },
  { value: 'home', label: 'Home collection' },
];
const FASTING = [
  { value: '', label: 'All' },
  { value: 'no', label: 'No fasting required' },
  { value: 'yes', label: 'Fasting required' },
];
const SORTS = [
  { value: '', label: 'Recommended' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'fastest', label: 'Fastest report' },
] as const;

/** A choice from the address, or '' if an old or mistyped link holds something else. */
const choice = <T extends string>(options: ReadonlyArray<{ value: T }>, value: string) =>
  options.find((o) => o.value === value)?.value ?? '';

/** Public: the test catalogue with prices and preparation. Ordering happens in the patient's account. */
export function SiteLabTestsPage() {
  const { page, get, set } = useListParams();
  const categories = useDiagnosticCategories();
  const selection = useSelectedBranch();
  useBranchPicked(() => set({ page: 1 }));
  const mode = choice(MODES, get('mode'));
  const fasting = choice(FASTING, get('fasting'));
  const sort = choice(SORTS, get('sort')) || undefined;
  const filtered = Boolean(get('search') || get('category') || mode || fasting);
  const query = useDiagnosticTests(
    {
      page,
      limit: 12,
      search: orUndefined(get('search')),
      category: orUndefined(get('category')),
      branchId: orUndefined(selection.branchId),
      // Every test can be done at the hospital, so "Hospital lab" means those done only there.
      ...(mode && { homeCollection: mode === 'home' ? ('true' as const) : ('false' as const) }),
      ...(fasting && { fasting: fasting === 'yes' ? ('true' as const) : ('false' as const) }),
      sort,
      // Unfiltered, packages have their own section above the tests.
      ...(!filtered && { kind: 'test' as const }),
    },
    { enabled: selection.ready },
  );
  const all = [
    { value: '', label: 'All tests' },
    ...(categories.data ?? []).map((c) => ({ value: c, label: c })),
  ];
  const reset = () =>
    set({ search: undefined, category: undefined, mode: undefined, fasting: undefined, sort: undefined });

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

      {/* Search, filters and categories */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3">
        <div className="grid grid-cols-2 items-end gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1fr)_repeat(3,11.5rem)_auto] [&_select]:h-10 [&_select]:rounded-lg">
          <div className="col-span-2 lg:col-span-1 [&_label]:h-10 [&_label]:w-full [&_label]:rounded-lg">
            <SearchInput
              value={get('search')}
              onChange={(search) => set({ search })}
              placeholder="Search tests"
            />
          </div>
          <SelectField
            label="Collection mode"
            value={mode}
            onChange={(e) => set({ mode: e.target.value })}
            options={MODES}
          />
          <SelectField
            label="Fasting / Prep"
            value={fasting}
            onChange={(e) => set({ fasting: e.target.value })}
            options={FASTING}
          />
          <SelectField
            label="Sort by"
            value={sort ?? ''}
            onChange={(e) => set({ sort: e.target.value })}
            options={[...SORTS]}
          />
          <Button
            variant="secondary"
            onClick={reset}
            disabled={!filtered && !sort}
            className="h-10 rounded-lg px-3 lg:h-10"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Reset filters
          </Button>
        </div>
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

      {!filtered && <PackagesSection sort={sort} branchId={selection.branchId} enabled={selection.ready} />}

      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <SearchX className="size-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-base font-semibold text-slate-900">
              {filtered ? 'No tests match your filters' : 'No tests at this branch yet'}
            </p>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              {filtered
                ? `Nothing${selection.branch ? ` at ${selection.branch.name}` : ''} matches these filters. Try fewer of them${selection.branches.length > 1 ? ', or change the branch above' : ''}.`
                : 'Tests will appear here once they are added. Please check back soon or contact us.'}
            </p>
            {filtered ? (
              <button
                type="button"
                onClick={reset}
                className={cn(buttonStyles({ variant: 'secondary' }), 'mt-5 rounded-lg')}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset filters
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
                  {mode === 'lab' && <> done only at the hospital lab</>}
                  {mode === 'home' && <> with home collection</>}
                  {fasting && <>, {fasting === 'yes' ? 'fasting required' : 'no fasting required'}</>}
                </span>
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1">
              {items.map((t) => (
                <TestCard key={t.id} test={t} wide />
              ))}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="tests" />
            )}
          </div>
        )}
      </QueryState>

      <div className="grid gap-6 sm:gap-8 xl:grid-cols-2 xl:gap-5">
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
    </div>
  );
}

/** Health check-up packages at this branch: their tests, price and preparation, booked in one go. */
function PackagesSection({
  branchId,
  enabled,
  sort,
}: {
  branchId: string;
  enabled: boolean;
  sort: (typeof SORTS)[number]['value'] | undefined;
}) {
  const packages = useDiagnosticTests(
    { page: 1, limit: 12, kind: 'package', branchId: branchId || undefined, sort: sort || undefined },
    { enabled },
  );
  const items = packages.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="packages-heading" className="space-y-3 sm:space-y-4">
      <div>
        <h2 id="packages-heading" className="text-lg font-semibold text-slate-900 sm:text-xl">
          Health check-up packages
        </h2>
        <p className="text-sm text-slate-500">
          Several tests together, at one price, from one visit or home collection.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1">
        {items.map((t) => (
          <TestCard key={t.id} test={t} wide />
        ))}
      </div>
    </section>
  );
}
