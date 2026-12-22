import { CalendarCheck, FlaskConical } from 'lucide-react';
import { useNavigate } from 'react-router';

import { Button } from '@/components/ui';
import { useBranchSelection } from '@/features/branches';
import { useDiagnosticTests } from '@/features/diagnostics';
import { saveBasket, type OrderTestsState } from '@/features/lab-orders';
import { formatCurrency } from '@/lib/format';
import type { Prescription } from '@/types/api';

type Props = { prescription: Pick<Prescription, 'tests' | 'branch' | 'forMember'> };

/**
 * The tests on a prescription. `bookable` (the patient's own view): those the hospital offers at the
 * doctor's branch show their price and can be booked there in one tap.
 */
export function PrescribedTests({ prescription, bookable = false }: Props & { bookable?: boolean }) {
  return bookable && prescription.tests.some((t) => t.testId) ? (
    <BookableTests prescription={prescription} />
  ) : (
    <TestList prescription={prescription} />
  );
}

function BookableTests({ prescription: p }: Props) {
  const navigate = useNavigate();
  const ids = p.tests.flatMap((t) => t.testId ?? []);
  const query = useDiagnosticTests({ page: 1, limit: 50, ids: ids.join(','), branchId: p.branch.id });
  // In the prescription's order, each once.
  const tests = [...new Set(ids)].flatMap((id) => query.data?.items.find((t) => t.id === id) ?? []);
  const total = tests.reduce((sum, t) => sum + t.price, 0);

  const book = () => {
    useBranchSelection.getState().choose(p.branch.id);
    saveBasket(tests);
    void navigate('/order-tests', {
      state: {
        order: true,
        ...(p.forMember && { familyMemberId: p.forMember.id }),
      } satisfies OrderTestsState,
    });
  };

  return (
    <div className="space-y-3">
      <TestList
        prescription={p}
        note={(t) => {
          if (!query.data) return undefined;
          const offered = tests.find((x) => x.id === t.testId);
          return offered ? formatCurrency(offered.price) : 'Ask at the hospital';
        }}
      />
      {tests.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brand-50 px-3.5 py-3">
          <p className="min-w-0 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">
              {tests.length} test{tests.length === 1 ? '' : 's'} · {formatCurrency(total)}
            </span>
            <span className="block text-xs text-slate-600">
              At {p.branch.name}, where your doctor sees you
            </span>
          </p>
          <Button onClick={book} className="max-sm:w-full">
            <CalendarCheck className="size-4" aria-hidden="true" />
            Book {tests.length === 1 ? 'this test' : 'these tests'}
          </Button>
        </div>
      )}
    </div>
  );
}

function TestList({
  prescription: p,
  note,
}: Props & { note?: (test: Prescription['tests'][number]) => string | undefined }) {
  return (
    <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
      {p.tests.map((t, i) => (
        <li key={i} className="flex items-start gap-3 px-3 py-2.5">
          <FlaskConical className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium break-words text-slate-900">{t.name}</p>
            {t.instructions && <p className="text-xs break-words text-slate-500">{t.instructions}</p>}
          </div>
          {note?.(t) && <span className="shrink-0 text-sm text-slate-600">{note(t)}</span>}
        </li>
      ))}
    </ul>
  );
}
