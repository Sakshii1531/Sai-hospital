import {
  CheckCheck,
  CircleCheck,
  Clock3,
  Eye,
  FlaskConical,
  Hourglass,
  RefreshCw,
  Stethoscope,
  TestTube,
  TriangleAlert,
  Upload,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { FilterSelect } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, PageHeader, SegmentedTabs, Stat, StatGroup } from '@/components/ui';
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
import { SampleCardModal } from '../components/SampleCardModal';
import { CollectionWindowTag } from '../components/CollectionWindow';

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
const VISIT: Record<NonNullable<LabTicket['doctorVisit']>['state'], { label: string; tone: PillTone }> = {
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
  const [viewing, setViewing] = useState<LabTicket | null>(null);
  const tab = TABS.find((t) => t === get('show')) ?? 'waiting';
  const listed = q.tickets.filter((t) => tabOf(t) === tab);
  const count = (t: Tab) => q.tickets.filter((x) => tabOf(x) === t).length;

  const collect = (t: LabTicket) => {
    if (
      t.state === 'expected' &&
      !window.confirm(`${t.name} was not checked in at the reception. Mark the sample as collected anyway?`)
    )
      return;
    setStatus.mutate(
      { id: t.orderId, status: 'sample_collected' },
      {
        onSuccess: () => {
          setCollected(t);
          setViewing(null);
        },
      },
    );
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
                onView={() => setViewing(t)}
                onCollect={canCollect ? () => collect(t) : undefined}
              />
            ))}
          </ul>
        )}
      </section>
      <SampleCardModal
        orderId={viewing?.orderId ?? null}
        onClose={() => setViewing(null)}
        busy={setStatus.isPending}
        onCollect={viewing && canCollect ? () => collect(viewing) : undefined}
      />
      {isToday && (
        <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Updates by itself. Patients see each step in their app.
        </p>
      )}
    </div>
  );
}

/** A small rounded label in the row's status line. */
function Pill({ tone, icon: Icon, children }: { tone: PillTone; icon: LucideIcon; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
        PILL[tone],
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}

type PillTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';
const PILL: Record<PillTone, string> = {
  neutral: 'bg-slate-50 text-slate-600 ring-slate-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
};

function TicketRow({
  ticket: t,
  day,
  showBranch,
  busy,
  onView,
  onCollect,
}: {
  ticket: LabTicket;
  day: string;
  showBranch: boolean;
  busy: boolean;
  onView: () => void;
  onCollect?: () => void;
}) {
  const open = t.state === 'waiting' || t.state === 'expected';
  const fasting = Math.max(0, ...t.tests.map((x) => x.fastingHours ?? 0));
  const visit = t.doctorVisit && VISIT[t.doctorVisit.state];
  const slot =
    t.doctorVisit && (t.doctorVisit.state === 'expected' || t.doctorVisit.state === 'waiting')
      ? formatTimeOfDay(t.doctorVisit.time)
      : undefined;
  const when =
    (t.state === 'waiting' && t.checkedInAt && `Checked in ${clockTime(t.checkedInAt)}`) ||
    (t.state === 'expected' &&
      t.date !== day &&
      `Booked for ${formatDate(t.date, { day: 'numeric', month: 'short' })}`) ||
    (t.state === 'collected' && t.reportExpectedAt && `Report due ${formatMoment(t.reportExpectedAt)}`) ||
    (t.state === 'report_ready' && 'Report ready') ||
    undefined;
  const meta = [t.bookingNo ?? t.orderNo, showBranch ? t.branch.name : undefined].filter(Boolean);

  return (
    <li className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:gap-5 sm:px-5">
      <div className="flex min-w-0 flex-1 gap-4">
        {/* The ticket the patient was given at the reception. */}
        <div
          className={cn(
            'flex size-14 shrink-0 flex-col items-center justify-center rounded-xl',
            t.state === 'waiting'
              ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/20'
              : 'bg-slate-100 text-slate-500',
          )}
        >
          {t.ticketNo === undefined ? (
            <FlaskConical className="size-5" aria-hidden="true" />
          ) : (
            <>
              <span className="text-[10px] font-semibold tracking-wider uppercase opacity-75">Token</span>
              <span className="tabular -mt-0.5 font-mono text-xl leading-none font-bold">{t.ticketNo}</span>
            </>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <p className="font-semibold break-words text-slate-900">{t.name}</p>
              <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
                {t.phone && (
                  <>
                    <a href={telLink(t.phone)} className="text-brand-700 hover:underline">
                      {t.phone}
                    </a>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                {meta.map((m, i) => (
                  <span key={m} className="inline-flex items-center gap-1.5">
                    {i > 0 && <span aria-hidden="true">·</span>}
                    {m}
                  </span>
                ))}
              </p>
            </div>
            {when && <p className="text-xs whitespace-nowrap text-slate-500">{when}</p>}
          </div>

          <ul className="flex flex-wrap gap-1.5" aria-label={`Tests of ${t.name}`}>
            {t.tests.map((x) => (
              <li
                key={x.code}
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-sm text-slate-800"
              >
                <TestTube className="size-3.5 shrink-0 text-violet-500" aria-hidden="true" />
                <span className="min-w-0 truncate">
                  {x.name}
                  {x.includes && (
                    <span className="text-xs text-slate-500"> ({x.includes.map((i) => i.name).join(', ')})</span>
                  )}
                </span>
                {x.sampleType && <span className="shrink-0 text-xs text-slate-500">{x.sampleType}</span>}
              </li>
            ))}
          </ul>

          {(visit || t.total > 0 || open) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {open && <CollectionWindowTag value={t.collectionWindow} />}
              {visit && (
                <Pill tone={visit.tone} icon={Stethoscope}>
                  <span>{visit.label}</span>
                  {slot && <span className="font-normal opacity-80">· {slot}</span>}
                </Pill>
              )}
              {open && fasting > 0 && (
                <Pill tone="warning" icon={TriangleAlert}>
                  Ask if they are fasting: {fasting} hours
                </Pill>
              )}
              {t.total > 0 &&
                (t.paymentStatus === 'paid' ? (
                  <Pill tone="success" icon={CircleCheck}>
                    Paid
                  </Pill>
                ) : t.paymentStatus === 'unpaid' ? (
                  <Pill tone="danger" icon={Wallet}>
                    Unpaid
                  </Pill>
                ) : (
                  <ItemPaymentBadge status={t.paymentStatus} />
                ))}
            </div>
          )}
          {t.notes && <p className="text-xs break-words text-slate-500">Note: {t.notes}</p>}
        </div>
      </div>

      <div className="flex shrink-0 gap-2 sm:justify-end">
        <Button
          variant="secondary"
          className="max-sm:flex-1"
          aria-label={`View ${t.name}'s sample collection card`}
          onClick={onView}
        >
          <Eye className="size-4" aria-hidden="true" />
          View
        </Button>
        {open && onCollect && (
          <Button
            variant={t.state === 'waiting' ? 'primary' : 'secondary'}
            className="max-sm:flex-1"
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
            className={cn(buttonStyles({ variant: 'secondary' }), 'max-sm:flex-1')}
          >
            {t.state === 'collected' && onCollect && <Upload className="size-4" aria-hidden="true" />}
            {t.state === 'collected' && onCollect ? 'Upload report' : 'View order'}
          </Link>
        )}
      </div>
    </li>
  );
}
