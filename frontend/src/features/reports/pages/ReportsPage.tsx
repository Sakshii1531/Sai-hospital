import { useMutation } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';

import { FilterSelect } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, DatePicker, PageHeader, Panel, Stat, StatGroup } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { downloadFile } from '@/lib/download';
import { formatCurrency, formatDate } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';

import { useReportSummary, type ReportSummary } from '../api';
import { ColumnChart } from '../components/ColumnChart';
import { RankedBars } from '../components/RankedBars';

const whole = new Intl.NumberFormat('en-IN');
const count = (n: number) => whole.format(n);
const percent = (part: number, of: number) => (of > 0 ? `${Math.round((part / of) * 100)}%` : '—');

/** Date presets, newest day = today. */
function presets(today: string) {
  const monthStart = `${today.slice(0, 8)}01`;
  return [
    { label: '7 days', from: addDays(today, -6) },
    { label: '30 days', from: addDays(today, -29) },
    { label: '90 days', from: addDays(today, -89) },
    { label: 'This month', from: monthStart },
  ];
}

const EXPORTS = [
  {
    dataset: 'appointments',
    label: 'Appointments',
    hint: 'Every visit by date, with patient, doctor, status and fee',
  },
  { dataset: 'payments', label: 'Payments', hint: 'Money received, with receipt numbers and methods' },
  { dataset: 'lab_orders', label: 'Lab orders', hint: 'Orders by visit date, with tests and totals' },
  {
    dataset: 'memberships',
    label: 'Membership sales',
    hint: 'Plans sold online and at the counter, with member IDs and validity',
  },
  { dataset: 'patients', label: 'New patients', hint: 'Patients who signed up, with contact details' },
] as const;

/** Admin: revenue, visits and lab figures for a date range and branch, with CSV exports. */
export function ReportsPage() {
  const { get, set } = useListParams();
  const today = hospitalToday();
  const to = get('to') || today;
  const from = get('from') || addDays(to, -29);
  const branchId = orUndefined(get('branchId'));
  const branches = useBranchOptions();
  const query = useReportSummary({ from, to, branchId });
  const exporting = useMutation({
    mutationFn: (dataset: (typeof EXPORTS)[number]['dataset']) =>
      downloadFile(`/reports/export/${dataset}.csv`, `${dataset}_${from}_to_${to}.csv`, {
        from,
        to,
        branchId,
      }),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        description="Revenue, visits and lab work over a period. Export the rows as CSV for Excel."
      />

      {/* Filters: one row, scoping everything below. */}
      <div className="filter-bar flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Period"
          className="filter-full flex overflow-hidden rounded-md border border-slate-300 bg-white shadow-xs"
        >
          {presets(today).map((p) => {
            const selected = from === p.from && to === today;
            return (
              <button
                key={p.label}
                type="button"
                aria-pressed={selected}
                onClick={() => set({ from: p.from, to: undefined })}
                className={cn(
                  'h-9 border-r border-slate-200 px-3 text-sm whitespace-nowrap last:border-r-0 max-md:flex-auto max-md:px-1',
                  selected ? 'bg-brand-600 font-medium text-white' : 'text-slate-700 hover:bg-slate-50',
                )}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="filter-full flex items-center gap-2">
          <DatePicker
            label="From"
            value={from}
            max={to}
            onChange={(day) => set({ from: day })}
            className="max-md:min-w-0 max-md:flex-1"
          />
          <span className="text-sm text-slate-500">to</span>
          <DatePicker
            label="To"
            value={to}
            min={from}
            onChange={(day) => set({ to: day })}
            className="max-md:min-w-0 max-md:flex-1"
          />
        </div>
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(id) => set({ branchId: id })}
          options={branches}
          className="filter-full"
        />
      </div>

      <QueryState query={query}>{(r) => <Report report={r} dimmed={query.isPlaceholderData} />}</QueryState>

      <Panel title="Export data (CSV)">
        <p className="mb-3 text-sm text-slate-500">
          Rows for {formatDate(from)} to {formatDate(to)}
          {branchId ? ', this branch' : ', all branches'}. Opens in Excel, Google Sheets or Numbers.
        </p>
        {exporting.isError && (
          <Alert tone="error" className="mb-3">
            {getErrorMessage(exporting.error)}
          </Alert>
        )}
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {EXPORTS.map((e) => (
            <button
              key={e.dataset}
              type="button"
              disabled={exporting.isPending}
              onClick={() => exporting.mutate(e.dataset)}
              className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40 disabled:opacity-60"
            >
              <FileSpreadsheet className="mt-0.5 size-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                  {e.label}
                  <Download className="size-3.5 text-slate-400" aria-hidden="true" />
                </span>
                <span className="block text-xs text-slate-500">
                  {exporting.isPending && exporting.variables === e.dataset ? 'Preparing…' : e.hint}
                </span>
              </span>
            </button>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function Report({ report: r, dimmed }: { report: ReportSummary; dimmed: boolean }) {
  const s = r.visits.byStatus;
  const closed = s.completed + s.no_show;
  return (
    <div className={cn('space-y-5 transition-opacity', dimmed && 'opacity-60')}>
      <StatGroup className="grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        <Stat
          label="Revenue"
          value={formatCurrency(r.revenue.net)}
          note={
            r.revenue.refunded
              ? `${formatCurrency(r.revenue.total)} received, ${formatCurrency(r.revenue.refunded)} refunded`
              : `${count(r.revenue.count)} payments`
          }
        />
        <Stat label="Visits" value={count(r.visits.total)} note={`${count(s.cancelled)} cancelled`} />
        <Stat
          label="Completed"
          value={count(s.completed)}
          note={`${percent(s.completed, closed)} of finished visits`}
        />
        <Stat
          label="Did not come"
          value={count(s.no_show)}
          note={`${percent(s.no_show, closed)} of finished visits`}
        />
        <Stat label="New patients" value={count(r.newPatients)} note="All branches" />
        <Stat
          label="Lab orders"
          value={count(r.labOrders.total)}
          note={`${formatCurrency(r.labOrders.billed)} billed`}
        />
      </StatGroup>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Panel title="Received per day">
          {r.revenue.total === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No money received in this period.</p>
          ) : (
            <div className="py-2">
              <ColumnChart
                data={r.daily.map((d) => ({ date: d.date, value: d.revenue }))}
                label="Received"
                formatValue={formatCurrency}
                currency
              />
            </div>
          )}
        </Panel>
        <Panel title="Visits per day">
          {r.visits.total === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No visits in this period.</p>
          ) : (
            <div className="py-2">
              <ColumnChart
                data={r.daily.map((d) => ({ date: d.date, value: d.visits }))}
                label="Visits"
                formatValue={count}
              />
            </div>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Panel title="Received by source">
          <div className="py-2">
            <RankedBars
              formatValue={formatCurrency}
              empty="No money received in this period."
              rows={[
                { key: 'appointment', label: 'Consultations', value: r.revenue.byPurpose.appointment },
                { key: 'lab_order', label: 'Lab tests', value: r.revenue.byPurpose.lab_order },
                { key: 'membership', label: 'Memberships', value: r.revenue.byPurpose.membership },
              ]}
            />
          </div>
        </Panel>
        <Panel title="Received by payment method">
          <div className="py-2">
            <RankedBars
              formatValue={formatCurrency}
              empty="No money received in this period."
              rows={[
                { key: 'online', label: 'Online', value: r.revenue.byMethod.online },
                { key: 'cash', label: 'Cash', value: r.revenue.byMethod.cash },
                { key: 'card', label: 'Card machine', value: r.revenue.byMethod.card },
                { key: 'upi', label: 'UPI at counter', value: r.revenue.byMethod.upi },
              ]}
            />
          </div>
        </Panel>
        <Panel title="Visits by department">
          <div className="py-2">
            <RankedBars
              formatValue={count}
              empty="No visits in this period."
              rows={r.byDepartment.map((d) => ({
                key: d.id,
                label: d.name,
                value: d.visits,
                note: `${count(d.completed)} completed`,
              }))}
            />
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[2fr_1fr]">
        <Panel title="Top doctors">
          {r.topDoctors.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No visits in this period.</p>
          ) : (
            <div className="-mx-4 overflow-x-auto sm:mx-0">
              <table className="w-full text-left text-sm max-sm:text-xs max-sm:[&_:is(td,th):not(:first-child)]:px-1 max-sm:[&_:is(td,th):last-child]:pr-4! sm:min-w-[34rem]">
                <thead className="text-xs text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="px-4 py-2 font-medium sm:px-2">Doctor</th>
                    <th className="px-2 py-2 text-right font-medium">Visits</th>
                    <th className="px-2 py-2 text-right font-medium">Completed</th>
                    <th className="px-2 py-2 text-right font-medium">Did not come</th>
                    <th className="px-4 py-2 text-right font-medium sm:px-2">Fees collected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.topDoctors.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-2 sm:px-2">
                        <p className="font-medium text-slate-900">{d.name}</p>
                        <p className="text-xs text-slate-500">{d.department}</p>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{count(d.visits)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{count(d.completed)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{count(d.noShow)}</td>
                      <td className="px-4 py-2 text-right tabular-nums sm:px-2">
                        {formatCurrency(d.feesCollected)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Most ordered lab tests">
          <div className="py-2">
            <RankedBars
              formatValue={count}
              empty="No lab orders in this period."
              rows={r.topTests.map((t) => ({
                key: t.name,
                label: t.name,
                value: t.orders,
                note: `${formatCurrency(t.amount)} billed`,
              }))}
            />
          </div>
        </Panel>
      </div>
    </div>
  );
}
