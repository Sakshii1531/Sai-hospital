import {
  Check,
  Clock,
  Droplet,
  Building2,
  FlaskConical,
  House,
  Info,
  Layers,
  MapPin,
  Package,
  Plus,
  ShoppingBasket,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { Pagination, SearchInput } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, Modal, PageHeader, StickyActionBar } from '@/components/ui';
import {
  IncludedTests,
  formatTurnaround,
  packageClash,
  useDiagnosticCategories,
  useDiagnosticTests,
} from '@/features/diagnostics';
import { useAuth } from '@/features/auth';
import { BranchBar, useBranchPicked, useSelectedBranch } from '@/features/branches';
import { addDoctorPath } from '@/features/combined-booking';
import { LabOrderForm, orderTestsState, readBasket, saveBasket } from '@/features/lab-orders';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { DiagnosticTest } from '@/types/api';

function CategoryTabs({
  categories,
  value,
  onChange,
}: {
  categories: string[];
  value: string;
  onChange: (value: string | undefined) => void;
}) {
  const all = [{ value: '', label: 'All tests' }, ...categories.map((c) => ({ value: c, label: c }))];
  return (
    <div
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
      role="tablist"
      aria-label="Category"
    >
      {all.map((c) => {
        const selected = c.value === value;
        return (
          <button
            key={c.value || 'all'}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(c.value || undefined)}
            className={cn(
              'flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium whitespace-nowrap transition-colors',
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
  );
}

function TestCard({
  test: t,
  added,
  onToggle,
}: {
  test: DiagnosticTest;
  added: boolean;
  onToggle: () => void;
}) {
  return (
    <article
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-white p-4 transition-colors',
        added ? 'border-brand-300 ring-1 ring-brand-300' : 'border-slate-200',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
          {t.isPackage ? (
            <Package className="size-5" aria-hidden="true" />
          ) : (
            <FlaskConical className="size-5" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug text-slate-900">{t.name}</h3>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
            <Layers className="size-3.5" aria-hidden="true" />
            {t.category}
            {t.isPackage && (
              <span className="ml-1 rounded-full bg-violet-100 px-1.5 py-px text-[11px] font-semibold text-violet-700">
                Package
              </span>
            )}
          </p>
        </div>
      </div>
      {t.includes && <IncludedTests includes={t.includes} />}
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
        <li className="flex items-center gap-2">
          <MapPin className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="truncate">{t.branches.map((b) => b.name).join(', ')}</span>
        </li>
        {t.homeCollection && (
          <li className="flex items-center gap-2 font-medium text-sky-700">
            <House className="size-4 shrink-0" aria-hidden="true" />
            Home sample collection available
          </li>
        )}
        {t.fastingHours ? (
          <li className="flex items-center gap-2 text-amber-800">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            {t.fastingHours} hours fasting
          </li>
        ) : null}
      </ul>
      {t.preparation && (
        <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t.preparation}
        </p>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <p className="text-lg font-semibold text-slate-900">{formatCurrency(t.price)}</p>
        <Button size="sm" variant={added ? 'primary' : 'secondary'} aria-pressed={added} onClick={onToggle}>
          {added ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Plus className="size-4" aria-hidden="true" />
          )}
          {added ? 'Added' : t.isPackage ? 'Add package' : 'Add test'}
        </Button>
      </div>
    </article>
  );
}

/** Patient: browse the test catalogue, pick tests and order them for a branch visit. */
export function LabTestsPage() {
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
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const isPatient = user?.role === 'patient';
  // Kept for the tab's session, so a visitor who signs in to order comes back to the same basket.
  const [basket, setBasket] = useState<DiagnosticTest[]>(readBasket);
  useEffect(() => saveBasket(basket), [basket]);
  // "Book these tests" on a prescription arrives with the basket filled, ready to choose how.
  const prescribed = orderTestsState(location.state);
  const [ordering, setOrdering] = useState<'choose' | 'visit' | null>(
    prescribed && basket.length ? 'choose' : null,
  );
  const atHome = basket.filter((t) => t.homeCollection);
  const notAtHome = basket.filter((t) => !t.homeCollection);
  const inBasket = (id: string) => basket.some((t) => t.id === id);
  // A package and a test it already has can't both be chosen: said here, not at checkout.
  const [clash, setClash] = useState<string>();
  const toggle = (test: DiagnosticTest) => {
    if (inBasket(test.id)) {
      setClash(undefined);
      return setBasket((list) => list.filter((t) => t.id !== test.id));
    }
    const problem = packageClash(basket, test);
    setClash(problem);
    if (!problem) setBasket((list) => [...list, test]);
  };
  const total = basket.reduce((sum, t) => sum + t.price, 0);

  return (
    <div className={cn('space-y-4 lg:space-y-5', basket.length > 0 && 'pb-24 lg:pb-0')}>
      <PageHeader
        title="Lab tests"
        description="Blood tests, scans and more, with prices and how to prepare."
      />
      <SearchInput value={get('search')} onChange={(search) => set({ search })} placeholder="Search tests" />
      <BranchBar selection={selection} />
      <CategoryTabs
        categories={categories.data ?? []}
        value={get('category')}
        onChange={(category) => set({ category })}
      />
      {clash && <Alert tone="info">{clash}.</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No tests found"
            description="Try another search or category, or change the branch above."
          />
        }
      >
        {({ items, meta }) => (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((t) => (
                <TestCard key={t.id} test={t} added={inBasket(t.id)} onToggle={() => toggle(t)} />
              ))}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="tests" />
            )}
          </div>
        )}
      </QueryState>

      {basket.length > 0 && (
        <StickyActionBar>
          <span className="hidden size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 sm:flex">
            <ShoppingBasket className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-500">
              {basket.length} test{basket.length === 1 ? '' : 's'} selected
            </p>
            <p className="font-semibold text-slate-900">{formatCurrency(total)}</p>
          </div>
          <Button variant="ghost" aria-label="Clear selection" onClick={() => setBasket([])}>
            <X className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Clear</span>
          </Button>
          <Button
            onClick={() =>
              isPatient ? setOrdering('choose') : navigate('/login', { state: { from: location.pathname } })
            }
          >
            {isPatient ? 'Book lab tests' : 'Sign in to book'}
          </Button>
        </StickyActionBar>
      )}
      <Modal
        open={ordering === 'choose'}
        onClose={() => setOrdering(null)}
        title="How would you like to give your sample?"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setOrdering('visit')}
            className="flex flex-col items-start gap-2 rounded-xl border border-slate-200 p-4 text-left hover:border-brand-400"
          >
            <Building2 className="size-6 text-brand-600" aria-hidden="true" />
            <span className="font-semibold text-slate-900">Visit the hospital</span>
            <span className="text-sm text-slate-600">
              Choose a day, and give your sample at the branch's lab.
            </span>
          </button>
          <button
            type="button"
            disabled={atHome.length === 0}
            onClick={() => {
              void navigate(`/home-collection/book?tests=${atHome.map((t) => t.id).join(',')}`);
            }}
            className="flex flex-col items-start gap-2 rounded-xl border border-slate-200 p-4 text-left hover:border-brand-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <House className="size-6 text-sky-600" aria-hidden="true" />
            <span className="font-semibold text-slate-900">Home sample collection</span>
            <span className="text-sm text-slate-600">
              {atHome.length === 0
                ? 'None of these tests can be collected at home.'
                : 'A technician visits you at a time you pick.'}
            </span>
          </button>
        </div>
        {atHome.length > 0 && notAtHome.length > 0 && (
          <p className="mt-3 text-sm text-amber-800">
            Not available at home, so left out of a home booking: {notAtHome.map((t) => t.name).join(', ')}.
          </p>
        )}
      </Modal>
      <Modal open={ordering === 'visit'} onClose={() => setOrdering(null)} title="Book lab tests" size="lg">
        <LabOrderForm
          forPatient
          initialTests={basket}
          initialFamilyMemberId={prescribed?.familyMemberId}
          onCancel={() => setOrdering(null)}
          onDone={(order) => {
            setBasket([]);
            // Next: "Would you like to book a doctor too?", then the bill.
            void navigate(addDoctorPath(order.id));
          }}
        />
      </Modal>
    </div>
  );
}
