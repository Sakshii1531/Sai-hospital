import { X } from 'lucide-react';
import { useState } from 'react';

import { SearchInput } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert } from '@/components/ui';
import { packageClash, useDiagnosticTests } from '@/features/diagnostics';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { DiagnosticTest } from '@/types/api';

import type { PickedTest } from '../draft';

export const MAX_TESTS = 30;

/** Search the tests of a branch, or those a technician can collect at home, and tick some. */
export function TestPicker({
  where,
  value,
  onChange,
}: {
  where: { branchId: string } | { homeCollection: 'true' };
  value: PickedTest[];
  onChange: (tests: PickedTest[]) => void;
}) {
  const [search, setSearch] = useState('');
  const [clash, setClash] = useState<string>();
  const tests = useDiagnosticTests(
    { page: 1, limit: 100, isActive: 'true', ...where, search: search || undefined },
    { enabled: !('branchId' in where) || Boolean(where.branchId) },
  );

  const toggle = (t: DiagnosticTest) => {
    if (value.some((x) => x.id === t.id)) {
      setClash(undefined);
      return onChange(value.filter((x) => x.id !== t.id));
    }
    if (value.length >= MAX_TESTS) return setClash(`At most ${MAX_TESTS} tests in one booking`);
    // A package and a test it already has can't both be chosen.
    const problem = packageClash(value, t);
    setClash(problem);
    if (problem) return;
    const { id, name, price, fastingHours, isPackage, includes } = t;
    onChange([
      ...value,
      {
        id,
        name,
        price,
        isPackage,
        ...(fastingHours && { fastingHours }),
        ...(includes && { includes: includes.map((i) => ({ id: i.id, name: i.name })) }),
      },
    ]);
  };

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Chosen tests">
          {value.map((t) => (
            <li
              key={t.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 py-1 pr-1 pl-3 text-sm text-brand-800"
            >
              {t.name}
              <button
                type="button"
                aria-label={`Remove ${t.name}`}
                onClick={() => onChange(value.filter((x) => x.id !== t.id))}
                className="rounded-full p-1 hover:bg-brand-100"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Search tests or packages, e.g. CBC, thyroid, lipid"
        className="sm:w-full sm:max-w-lg"
      />
      {clash && <Alert tone="info">{clash}.</Alert>}
      <QueryState
        query={tests}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No tests found" description="Try another search." />}
      >
        {({ items }) => (
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
            {items.map((t) => {
              const checked = value.some((x) => x.id === t.id);
              return (
                <label
                  key={t.id}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-sm last:border-0',
                    checked && 'bg-brand-50',
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-brand-600"
                    checked={checked}
                    onChange={() => toggle(t)}
                  />
                  <span className="min-w-0 flex-1">
                    {t.name} <span className="text-xs text-slate-500">· {t.category}</span>
                    {t.fastingHours ? (
                      <span className="block text-xs text-amber-800">{t.fastingHours} hours fasting</span>
                    ) : null}
                    {t.includes && (
                      <span className="block text-xs text-slate-500">
                        Package: {t.includes.map((i) => i.name).join(', ')}
                      </span>
                    )}
                  </span>
                  <span className="font-medium">{formatCurrency(t.price)}</span>
                </label>
              );
            })}
          </div>
        )}
      </QueryState>
    </div>
  );
}
