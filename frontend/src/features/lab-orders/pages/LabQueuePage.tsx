import {
  CheckCheck,
  Clock3,
  FlaskConical,
  Hourglass,
  RefreshCw,
  Stethoscope,
  TestTube,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { FilterSelect } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import {
  Alert,
  Badge,
  Button,
  buttonStyles,
  PageHeader,
  SegmentedTabs,
  Stat,
  StatGroup,
  type BadgeTone,
} from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { useBranchOptions } from '@/features/branches';
import { ItemPaymentBadge } from '@/features/payments';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { clockTime, formatDate, formatMoment, formatTimeOfDay, telLink } from '@/lib/format';
import { hospitalToday } from '@/lib/hospital-date';
import type { LabQueue, LabTicket } from '@/types/api';

import { useLabQueue, useSetLabOrderStatus } from '../api';

const TABS = ['waiting', 'expected', 'done'] as const;
type Tab = (typeof TABS)[number];
const tabOf = (t: LabTicket): Tab => (t.state === 'waiting' || t.state === 'expected' ? t.state : 'done');

const EMPTY: Record<Tab, { title: string; description: string }> = {
  waiting: {
    title: 'Nobody is waiting',
    description: 'People appear here as soon as the reception checks them in.',
  },
  expected: { title: 'Nobody else is expected', description: 'Everyone booked for this day has come.' },
  done: { title: 'No samples taken yet', description: 'Samples you mark as collected are listed here.' },
};

/** Where the doctor visit booked with the tests stands: whether to take this person first. */
const VISIT: Record<NonNullable<LabTicket['doctorVisit']>['state'], { label: string; tone: BadgeTone }> = {
  later: { label: 'Doctor visit on another day', tone: 'neutral' },
  expected: { label: 'Doctor visit still to come', tone: 'neutral' },
  waiting: { label: 'Also waiting for the doctor', tone: 'warning' },
  with_doctor: { label: 'With the doctor now', tone: 'info' },
  done: { label: 'Doctor visit done', tone: 'success' },
  not_coming: { label: 'Doctor visit not taking place', tone: 'neutral' },
};

const BRANCH_KEY = 'lab-queue-branch';

/**
 * The sample collection desk: who is here to give a sample, in the order the reception checked
 * them in, and who is still to come. Nothing of a doctor visit but where it stands.
 */
export function LabQueuePage() {
  const { get, set } = useListParams();
  const branches = useBranchOptions();
  const today = hospitalToday();
  const date = get('date') || today;
  // The counter's computer stays at one branch: its choice is kept.
  const [branchId, setBranchId] = useState(() => localStorage.getItem(BRANCH_KEY) ?? '');
  const query = useLabQueue({ branchId: orUndefined(branchId), date });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Lab queue"
        description={`Sample collection, ${date === today ? 'today, ' : ''}${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect
              label="All branches"
              value={branchId}
              onChange={(value) => {
                localStorage.setItem(BRANCH_KEY, value);
                setBranchId(value);
              }}
              options={branches}
            />
            <input
              type="date"
              aria-label="Day"
              value={date}
              onChange={(e) => set({ date: orUndefined(e.target.value) })}
              className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-sm shadow-xs focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
            />
            {date !== today && (
              <Button variant="secondary" onClick={() => set({ date: undefined })}>
                Today
              </Button>
            )}
          </div>
        }
      />
      <QueryState query={query}>
        {(queue) => (
          <Queue
            queue={queue}
            isToday={date === today}
            allBranches={!branchId && branches.length > 1}
            dimmed={query.isPlaceholderData}
          />
        )}
      </QueryState>
    </div>
  );
}

function Queue({
  queue: q,
  isToday,
  allBranches,
  dimmed,
}: {
  queue: LabQueue;
  isToday: boolean;
  allBranches: boolean;
  dimmed: boolean;
}) {
  const { get, set } = useListParams();
  const { can } = usePermissions();
  const canCollect = can('lab_orders.manage') && q.date <= hospitalToday();
  const setStatus = useSetLabOrderStatus();
  const [collected, setCollected] = useState<LabTicket | null>(null);
  const tab = TABS.find((t) => t === get('show')) ?? 'waiting';
  const listed = q.tickets.filter((t) => tabOf(t) === tab);
  const count = (t: Tab) => q.tickets.filter((x) => tabOf(x) === t).length;

  const collect = (t: LabTicket) => {
    if (
      t.state === 'expected' &&
      !window.confirm(`${t.name} was not checked in at the reception. Mark the sample as collected anyway?`)
    )
      return;
    setStatus.mutate({ id: t.orderId, status: 'sample_collected' }, { onSuccess: () => setCollected(t) });
  };

  return (
    <div className={cn('space-y-5', dimmed && 'opacity-60')}>
      <StatGroup className="grid-cols-2 sm:grid-cols-4">
        <Stat label="Waiting" value={q.summary.waiting} note="Checked in" />
        <Stat label="Expected" value={q.summary.expected} note="Not here yet" />
        <Stat label="Sample collected" value={q.summary.collected} note="Report to come" />
        <Stat label="Report ready" value={q.summary.reportReady} note="Sent to the patient" />
      </StatGroup>

      {setStatus.isError && <Alert tone="error">{getErrorMessage(setStatus.error)}</Alert>}
      {collected && (
        <Alert tone="success">
          <strong className="font-semibold">{collected.name}</strong>: sample collected.
          {collected.doctorVisit &&
            (collected.doctorVisit.state === 'waiting' || collected.doctorVisit.state === 'expected') &&
            ' Send them to the doctor’s waiting area next.'}
        </Alert>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-3">
          <SegmentedTabs
            label="Lab queue"
            value={tab}
            onChange={(value) => set({ show: value })}
            tabs={[
              { value: 'waiting', label: `Waiting (${count('waiting')})`, icon: Hourglass },
              { value: 'expected', label: `Expected (${count('expected')})`, icon: Clock3 },
              { value: 'done', label: `Collected (${count('done')})`, icon: CheckCheck },
            ]}
          />
        </div>
        {listed.length === 0 ? (
          <div className="p-4">
            <EmptyState {...EMPTY[tab]} />
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {listed.map((t) => (
              <TicketRow
                key={t.orderId}
                ticket={t}
                day={q.date}
                showBranch={allBranches}
                busy={setStatus.isPending}
                onCollect={canCollect ? () => collect(t) : undefined}
              />
            ))}
          </ul>
        )}
      </section>
      {isToday && (
        <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Updates by itself. Patients see each step in their app.
        </p>
      )}
    </div>
  );
}

function TicketRow({
  ticket: t,
  day,
  showBranch,
  busy,
  onCollect,
}: {
  ticket: LabTicket;
  day: string;
  showBranch: boolean;
  busy: boolean;
  onCollect?: () => void;
}) {
  const open = t.state === 'waiting' || t.state === 'expected';
  const fasting = Math.max(0, ...t.tests.map((x) => x.fastingHours ?? 0));
  const visit = t.doctorVisit && VISIT[t.doctorVisit.state];
  return (
    <li className="flex flex-col gap-3 px-4 py-4 lg:grid lg:grid-cols-[3.5rem_13rem_minmax(0,1fr)_13rem_9.5rem] lg:items-start lg:gap-4">
      <div className="flex items-center gap-3 lg:contents">
        <span
          className={cn(
            'tabular flex h-11 w-14 shrink-0 items-center justify-center rounded-lg font-mono text-lg font-bold',
            t.state === 'waiting' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500',
          )}
        >
          {t.ticketNo === undefined ? (
            <FlaskConical className="size-5" aria-hidden="true" />
          ) : (
            <>
              <span className="sr-only">Ticket </span>
              {t.ticketNo}
            </>
          )}
        </span>
        <div className="min-w-0">
          <p className="font-medium break-words text-slate-900">{t.name}</p>
          {t.phone && (
            <a href={telLink(t.phone)} className="text-xs text-brand-700 hover:underline">
              {t.phone}
            </a>
          )}
          <p className="text-xs text-slate-500">{t.bookingNo ?? t.orderNo}</p>
          {showBranch && <p className="text-xs text-slate-500">{t.branch.name}</p>}
        </div>
      </div>

      <div className="min-w-0 space-y-1.5">
        <ul className="space-y-1 text-sm text-slate-800" aria-label={`Tests of ${t.name}`}>
          {t.tests.map((x) => (
            <li key={x.code} className="flex items-start gap-2">
              <TestTube className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {x.name}
                {x.sampleType && <span className="text-slate-500"> · {x.sampleType}</span>}
              </span>
            </li>
          ))}
        </ul>
        {open && fasting > 0 && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <TriangleAlert className="size-3.5" aria-hidden="true" />
            Ask if they are fasting: {fasting} hours
          </p>
        )}
        {t.notes && <p className="text-xs break-words text-slate-500">Note: {t.notes}</p>}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 lg:flex-col">
        {visit && (
          <Badge tone={visit.tone} icon={Stethoscope}>
            {visit.label}
          </Badge>
        )}
        {t.doctorVisit && (t.doctorVisit.state === 'expected' || t.doctorVisit.state === 'waiting') && (
          <span className="text-xs text-slate-500">Slot {formatTimeOfDay(t.doctorVisit.time)}</span>
        )}
        {t.total > 0 && <ItemPaymentBadge status={t.paymentStatus} />}
        <span className="text-xs text-slate-500">
          {t.state === 'waiting' && t.checkedInAt && `Checked in ${clockTime(t.checkedInAt)}`}
          {t.state === 'expected' &&
            t.date !== day &&
            `Booked for ${formatDate(t.date, { day: 'numeric', month: 'short' })}`}
          {t.state === 'collected' && t.reportExpectedAt && `Report due ${formatMoment(t.reportExpectedAt)}`}
          {t.state === 'report_ready' && 'Report ready'}
        </span>
      </div>

      <div className="flex lg:justify-end">
        {open && onCollect && (
          <Button
            size="sm"
            variant={t.state === 'waiting' ? 'primary' : 'secondary'}
            className="max-lg:w-full"
            aria-label={`Sample collected from ${t.name}`}
            disabled={busy}
            onClick={onCollect}
          >
            <TestTube className="size-4" aria-hidden="true" />
            Sample collected
          </Button>
        )}
        {!open && (
          <Link
            to={`/admin/lab-orders?search=${encodeURIComponent(t.orderNo)}`}
            className={cn(buttonStyles({ variant: 'secondary', size: 'sm' }), 'max-lg:w-full')}
          >
            {t.state === 'collected' && onCollect && <Upload className="size-4" aria-hidden="true" />}
            {t.state === 'collected' && onCollect ? 'Upload report' : 'View order'}
          </Link>
        )}
      </div>
    </li>
  );
}
