import { ArrowRight, Clock, Droplet, FlaskConical, House, Info, Package } from 'lucide-react';
import { useNavigate } from 'react-router';

import { IncludedTests, formatTurnaround, packageClash } from '@/features/diagnostics';
import { readBasket, saveBasket, type OrderTestsState } from '@/features/lab-orders';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { DiagnosticTest } from '@/types/api';

/** Puts a test or package in the Lab tests basket and opens "how would you like to give your sample?". */
function useBookNow() {
  const navigate = useNavigate();
  return (t: DiagnosticTest) => {
    // What was chosen before stays, unless it is already part of this package.
    const kept = readBasket().filter((x) => x.id !== t.id && !packageClash([x], t) && !packageClash([t], x));
    saveBasket([...kept, t]);
    const state: OrderTestsState = { order: true };
    void navigate('/order-tests', { state });
  };
}

/**
 * One test or package: name, category and price; report time and sample; preparation; order link.
 * `wide`: on desktop, a full-width row with the price and booking button in a column on the right
 * (the same card as everywhere else on phones and tablets).
 */
export function TestCard({ test: t, wide = false }: { test: DiagnosticTest; wide?: boolean }) {
  const bookNow = useBookNow();
  return (
    <article
      className={cn(
        'group flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:border-brand-200 hover:shadow-md sm:p-5',
        wide ? 'max-lg:hover:-translate-y-0.5 lg:flex-row lg:gap-8 lg:p-6' : 'hover:-translate-y-0.5',
      )}
    >
      <div className={cn('flex flex-col', wide && 'lg:min-w-0 lg:flex-1')}>
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            {t.isPackage ? (
              <Package className="size-5" aria-hidden="true" />
            ) : (
              <FlaskConical className="size-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] leading-snug font-semibold text-slate-900">{t.name}</h3>
            <span className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {t.isPackage ? 'Package' : t.category}
            </span>
          </div>
          <p
            className={cn('shrink-0 text-lg font-semibold text-slate-900 tabular-nums', wide && 'lg:hidden')}
          >
            {formatCurrency(t.price)}
          </p>
        </div>

        {t.description && <p className="mt-3 line-clamp-2 text-sm text-slate-500">{t.description}</p>}
        {t.includes && <IncludedTests includes={t.includes} className="mt-3" />}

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
          {t.fastingHours ? (
            <li className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 font-medium text-amber-800">
              <Clock className="size-3.5" aria-hidden="true" />
              {t.fastingHours} hrs fasting
            </li>
          ) : null}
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
      </div>

      <div
        className={cn(
          'mt-auto pt-4',
          wide &&
            'lg:mt-0 lg:flex lg:w-52 lg:shrink-0 lg:flex-col lg:justify-center lg:gap-4 lg:border-l lg:border-slate-100 lg:pt-0 lg:pl-8',
        )}
      >
        {wide && (
          <p className="hidden text-2xl font-semibold tracking-tight text-slate-900 tabular-nums lg:block">
            {formatCurrency(t.price)}
          </p>
        )}
        <button
          type="button"
          onClick={() => bookNow(t)}
          className={cn(
            'inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800',
            wide &&
              'lg:h-11 lg:w-full lg:justify-center lg:gap-2 lg:rounded-lg lg:bg-brand-600 lg:text-white lg:hover:bg-brand-700 lg:hover:text-white',
          )}
        >
          {t.isPackage ? 'Book this package' : 'Book this test'}
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
      </div>
    </article>
  );
}
