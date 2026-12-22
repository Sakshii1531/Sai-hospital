import { Check, CircleX, FileText, Lock, TestTube } from 'lucide-react';
import type { ReactNode } from 'react';

import { Alert, Badge, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';

import { useOpenHcReport, type HomeCollection, type HomeCollectionStatus, type Quote } from '../api';
import {
  activityLabel,
  BOOKING_STATUS,
  CLOSED,
  PATIENT_FLOW,
  PAYMENT_STATUS,
  REPORT_STATUS,
  SAMPLE_STATUS,
} from '../status';

export function BookingStatusBadge({
  status,
  patient = false,
}: {
  status: HomeCollectionStatus;
  patient?: boolean;
}) {
  const s = BOOKING_STATUS[status];
  return <Badge tone={s.tone}>{(patient && s.patientLabel) || s.label}</Badge>;
}

export function HcPaymentBadge({
  booking: b,
}: {
  booking: Pick<HomeCollection, 'paymentStatus' | 'paymentMode'> & Partial<Pick<HomeCollection, 'status'>>;
}) {
  const s = PAYMENT_STATUS[b.paymentStatus];
  const label =
    b.paymentStatus !== 'unpaid'
      ? s.label
      : b.status === 'moved_to_lab'
        ? 'Pay at the lab'
        : b.paymentMode === 'cash_on_collection'
          ? 'Pay on collection'
          : s.label;
  return <Badge tone={s.tone}>{label}</Badge>;
}

/** Booked → technician → collected → lab → report, or a closed notice. */
export function BookingTracker({ status }: { status: HomeCollectionStatus }) {
  if (CLOSED.includes(status)) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700">
        <CircleX className="size-4" aria-hidden="true" />
        {BOOKING_STATUS[status].label}
      </p>
    );
  }
  const reached = PATIENT_FLOW.findIndex((step) => step.statuses.includes(status));
  return (
    <ol className="grid grid-cols-5" aria-label={`Progress: ${BOOKING_STATUS[status].label}`}>
      {PATIENT_FLOW.map((step, i) => {
        const done = i <= reached;
        return (
          <li
            key={step.key}
            className="relative flex flex-col items-center gap-1.5 text-center"
            aria-current={i === reached ? 'step' : undefined}
          >
            {i > 0 && (
              <span
                className={cn(
                  'absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2',
                  done ? 'bg-brand-600' : 'bg-slate-200',
                )}
                aria-hidden="true"
              />
            )}
            <span
              className={cn(
                'relative flex size-7 items-center justify-center rounded-full text-xs font-semibold',
                done ? 'bg-brand-600 text-white' : 'border-2 border-slate-200 bg-white text-slate-400',
              )}
            >
              {i < reached ? <Check className="size-3.5" aria-hidden="true" /> : i + 1}
            </span>
            <span
              className={cn(
                'text-[11px] leading-tight sm:text-xs',
                done ? 'font-medium text-slate-800' : 'text-slate-400',
              )}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Tests, charges, discount, tax and total. */
export function PriceBreakdown({
  items,
  pricing,
  paid,
  refunded,
}: {
  items: Quote['items'];
  pricing: Quote['pricing'];
  paid?: number;
  refunded?: number;
}) {
  const row = 'flex justify-between gap-3 px-3.5 py-2';
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
      {items.map((i) => (
        <li key={i.testId} className={row}>
          <span className="text-slate-700">
            {i.name}
            {i.includes && (
              <span className="block text-xs text-slate-500">
                Includes: {i.includes.map((x) => x.name).join(', ')}
              </span>
            )}
          </span>
          <span className="text-slate-700 tabular-nums">{formatCurrency(i.price)}</span>
        </li>
      ))}
      {pricing.discount > 0 && (
        <li className={cn(row, 'text-brand-700')}>
          <span>Membership saving</span>
          <span className="tabular-nums">−{formatCurrency(pricing.discount)}</span>
        </li>
      )}
      <li className={row}>
        <span className="text-slate-700">Home collection charge</span>
        <span className="text-slate-700 tabular-nums">
          {pricing.collectionCharge ? formatCurrency(pricing.collectionCharge) : 'Free'}
        </span>
      </li>
      {pricing.tax > 0 && (
        <li className={row}>
          <span className="text-slate-700">Taxes ({pricing.taxPercent}%)</span>
          <span className="text-slate-700 tabular-nums">{formatCurrency(pricing.tax)}</span>
        </li>
      )}
      <li className={cn(row, 'bg-slate-50 py-2.5 font-semibold text-slate-900')}>
        <span>Total</span>
        <span className="tabular-nums">{formatCurrency(pricing.total)}</span>
      </li>
      {paid !== undefined && paid > 0 && (
        <li className={cn(row, 'text-emerald-700')}>
          <span>Paid</span>
          <span className="tabular-nums">{formatCurrency(paid)}</span>
        </li>
      )}
      {refunded !== undefined && refunded > 0 && (
        <li className={cn(row, 'text-slate-600')}>
          <span>Refunded</span>
          <span className="tabular-nums">{formatCurrency(refunded)}</span>
        </li>
      )}
    </ul>
  );
}

/** Containers of a booking, with their codes and where each one is. */
export function SampleList({
  samples,
  showReplaced = false,
  actions,
}: {
  samples: HomeCollection['samples'];
  showReplaced?: boolean;
  /** Admin buttons per sample. */
  actions?: (sample: HomeCollection['samples'][number]) => ReactNode;
}) {
  const shown = showReplaced ? samples : samples.filter((s) => !s.replaced);
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
      {shown.map((s) => (
        <li
          key={s.id}
          className={cn(
            'flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5',
            s.replaced && 'opacity-60',
          )}
        >
          <div className="flex min-w-0 gap-2.5">
            <TestTube className="mt-0.5 size-4 shrink-0 text-red-500" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium text-slate-800">
                {s.sampleType} <span className="font-mono text-xs text-slate-500">{s.sampleCode}</span>
                {s.attempt > 1 && <span className="ml-1 text-xs text-slate-500">· visit {s.attempt}</span>}
              </p>
              <p className="text-xs text-slate-500">{s.tests.join(', ')}</p>
              {s.notCollectedReason && (
                <p className="text-xs text-red-700">Not collected: {s.notCollectedReason}</p>
              )}
              {s.rejection && (
                <p className="text-xs text-red-700">
                  Rejected by lab{s.rejection.note ? `: ${s.rejection.note}` : ''}
                  {s.rejection.recollect && ' · a new sample will be taken'}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Badge tone={SAMPLE_STATUS[s.status].tone}>{SAMPLE_STATUS[s.status].label}</Badge>
            {actions?.(s)}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Report files. Patients only ever receive released reports. */
export function ReportFiles({ booking: b, staff = false }: { booking: HomeCollection; staff?: boolean }) {
  const open = useOpenHcReport();
  if (b.reportsLocked) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <Lock className="size-4 text-slate-500" aria-hidden="true" />
        Your report is ready. Pay for the booking to view it.
      </p>
    );
  }
  if (b.reports.length === 0) {
    return (
      <p className="text-sm text-slate-500">
        {b.expectedReportAt
          ? `Expected by ${formatDate(b.expectedReportAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`
          : 'Reports appear here once the lab releases them.'}
        {b.reportDelayed && (
          <span className="ml-1 font-medium text-amber-700">· taking longer than usual</span>
        )}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {b.reports.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            isLoading={open.isPending && open.variables.reportId === r.id}
            onClick={() => open.mutate({ id: b.id, reportId: r.id })}
          >
            <FileText className="size-4" aria-hidden="true" />
            {r.fileName}
          </Button>
          <span className="text-xs text-slate-500">{r.tests.join(', ')}</span>
          {staff && <Badge tone={REPORT_STATUS[r.status].tone}>{REPORT_STATUS[r.status].label}</Badge>}
          {staff && r.rejectionNote && <span className="text-xs text-red-700">{r.rejectionNote}</span>}
        </div>
      ))}
      {b.status === 'partial_report' && (
        <p className="text-xs text-slate-500">More reports are on the way.</p>
      )}
      {open.isError && <Alert tone="error">{getErrorMessage(open.error)}</Alert>}
    </div>
  );
}

export type TimelineEntry = {
  key: string;
  action: string;
  at: string;
  note?: string;
  actor?: { name: string; role: string };
};

/** What happened, newest first. */
export function Timeline({ entries }: { entries: TimelineEntry[] }) {
  if (entries.length === 0) return <p className="text-sm text-slate-500">Nothing yet.</p>;
  const sorted = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <ol className="relative space-y-3 border-l border-slate-200 pl-4">
      {sorted.map((e) => (
        <li key={e.key} className="relative">
          <span
            className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-brand-600 ring-4 ring-white"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-slate-800">{activityLabel(e.action)}</p>
          <p className="text-xs text-slate-500">
            {formatDate(e.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
            {/* Patients get no staff names (the API sends an empty one): show nothing, not "· (admin)". */}
            {e.actor?.name &&
              ` · ${e.actor.name}${e.actor.role !== 'patient' ? ` (${e.actor.role.replace('_', ' ')})` : ''}`}
          </p>
          {e.note && <p className="mt-0.5 text-xs text-slate-600">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}
