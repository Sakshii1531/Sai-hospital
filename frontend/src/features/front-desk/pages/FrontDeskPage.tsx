import {
  CalendarClock,
  CircleCheck,
  Download,
  Hourglass,
  LayoutList,
  RefreshCw,
  Undo2,
  UserCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';

import { FilterSelect, SearchInput } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import {
  ActionMenu,
  Alert,
  Badge,
  Button,
  PageHeader,
  SegmentedTabs,
  Stat,
  StatGroup,
  type ActionMenuItem,
} from '@/components/ui';
import { PriorityBadge } from '@/features/appointments';
import { usePermissions } from '@/features/auth';
import { useBranchOptions } from '@/features/branches';
import { ItemPaymentBadge } from '@/features/payments';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import type { DeskDoctor, DeskVisit, Schemas } from '@/types/api';

import { useDeskAction, useDeskDoctors, useDeskInvoice, useDeskToday } from '../api';
import { CollectPaymentDialog } from '../components/CollectPaymentDialog';
import { WalkInDialog } from '../components/WalkInDialog';
import { canCollect, DESK_TABS, inTab, VISIT_STATE, type DeskTab } from '../desk';

/**
 * The reception of one branch, today: who is coming, checking them in, taking the fee, and booking
 * people who walk in. It holds nothing clinical; checked-in patients appear in their doctor's
 * queue ("My patients") by themselves.
 */
export function FrontDeskPage() {
  const { get, set } = useListParams();
  const { can } = usePermissions();
  // Administrators aren't tied to a branch: they choose. The reception's branch is their account's.
  const choosesBranch = can('appointments.manage');
  const branches = useBranchOptions();
  const branchId = choosesBranch ? get('branch') || branches[0]?.value : undefined;
  const ready = !choosesBranch || Boolean(branchId);
  const search = get('search');
  const today = useDeskToday(branchId, orUndefined(search), { enabled: ready });
  const [walkIn, setWalkIn] = useState(false);
  const [booked, setBooked] = useState<DeskVisit | null>(null);
  /** The search box keeps its own text: a new key empties it along with the search. */
  const [searchKey, setSearchKey] = useState(0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Front desk"
        description={
          today.data
            ? `${today.data.branch.name} · ${formatDate(today.data.date, { weekday: 'long', day: 'numeric', month: 'long' })}`
            : "Today's patients at your branch"
        }
        actions={
          <>
            {choosesBranch && branchId && (
              <select
                aria-label="Branch"
                value={branchId}
                onChange={(e) => set({ branch: e.target.value, doctor: undefined })}
                className="h-10 rounded-md border border-slate-300 bg-white px-2.5 text-sm shadow-xs lg:h-9"
              >
                {branches.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            )}
            <Button onClick={() => setWalkIn(true)} disabled={!today.data}>
              <UserPlus className="size-4" aria-hidden="true" />
              New walk-in
            </Button>
          </>
        }
      />
      <QueryState query={today}>
        {(data) => (
          <Desk
            key={data.branch.id}
            data={data}
            branchId={branchId}
            dimmed={today.isPlaceholderData}
            searchKey={searchKey}
            booked={booked}
            clearBooked={() => setBooked(null)}
          />
        )}
      </QueryState>
      <WalkInDialog
        open={walkIn}
        branchId={branchId}
        onClose={() => setWalkIn(false)}
        onBooked={(visit) => {
          setWalkIn(false);
          setBooked(visit);
          setSearchKey((key) => key + 1);
          set({ search: undefined });
        }}
      />
    </div>
  );
}

const paidText = (v: DeskVisit) =>
  v.payment === 'paid'
    ? ` ${formatCurrency(v.fee)} received.`
    : canCollect(v)
      ? ' The fee is still to be paid.'
      : '';

function Desk({
  data,
  branchId,
  dimmed,
  searchKey,
  booked,
  clearBooked,
}: {
  data: Schemas['DeskToday'];
  branchId?: string;
  dimmed: boolean;
  searchKey: number;
  /** The walk-in just booked. */
  booked: DeskVisit | null;
  clearBooked: () => void;
}) {
  const { get, set } = useListParams();
  const doctors = useDeskDoctors(branchId);
  const action = useDeskAction(branchId);
  const invoice = useDeskInvoice(branchId);
  const [paying, setPaying] = useState<DeskVisit | null>(null);
  /** What was just done, to say so: a check-in (or walk-in), or a payment. */
  const [done, setDone] = useState<{ visit: DeskVisit; what: 'check-in' | 'payment' } | null>(null);
  const news = booked ? { visit: booked, what: 'check-in' as const } : done;

  const { summary: s } = data;
  const search = get('search');
  const tab = DESK_TABS.find((t) => t === get('show')) ?? 'arriving';
  const doctorId = get('doctor');
  const listed = data.visits.filter((v) => !doctorId || v.doctor.id === doctorId);
  // A search looks everywhere: whoever is at the desk may be in any of the lists.
  const visits = search ? listed : listed.filter((v) => inTab(tab, v));
  const count = (t: DeskTab) => (search ? '' : ` (${listed.filter((v) => inTab(t, v)).length})`);
  const doctorOptions = [...new Map(data.visits.map((v) => [v.doctor.id, v.doctor.name]))].map(
    ([value, label]) => ({ value, label }),
  );

  const report = (visit: DeskVisit, what: 'check-in' | 'payment') => {
    clearBooked();
    setDone({ visit, what });
  };
  const checkIn = (v: DeskVisit) =>
    action.mutate({ id: v.id, action: 'check-in' }, { onSuccess: (visit) => report(visit, 'check-in') });
  const undo = (v: DeskVisit) =>
    action.mutate(
      { id: v.id, action: 'undo-check-in' },
      {
        onSuccess: () => {
          clearBooked();
          setDone(null);
        },
      },
    );
  const error = action.error ?? invoice.error;

  return (
    <div className="space-y-5">
      <StatGroup className="grid-cols-3 lg:grid-cols-6">
        <Stat label="Today" value={s.total} note="Hospital visits" />
        <Stat label="Not arrived" value={s.expected} note="Booked" />
        <Stat label="Waiting" value={s.waiting} note="Checked in" />
        <Stat label="With doctor" value={s.withDoctor} note="Right now" />
        <Stat label="Done" value={s.done} note="Seen today" />
        <Stat label="Fee to collect" value={s.unpaid} note={s.unpaid === 1 ? 'Visit' : 'Visits'} />
      </StatGroup>

      <DoctorStrip doctors={doctors.data ?? []} />

      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
      {news && (
        <Alert
          tone="success"
          action={
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              {news.what === 'check-in' && canCollect(news.visit) && (
                <Button size="sm" onClick={() => setPaying(news.visit)}>
                  Collect {formatCurrency(news.visit.fee)}
                </Button>
              )}
              {news.visit.payment === 'paid' && (
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={invoice.isPending}
                  onClick={() => invoice.mutate(news.visit.id)}
                >
                  Invoice
                </Button>
              )}
              {news.what === 'check-in' && !booked && news.visit.canUndoCheckIn && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={action.isPending}
                  onClick={() => undo(news.visit)}
                >
                  Undo
                </Button>
              )}
            </div>
          }
        >
          {news.what === 'check-in' ? (
            <>
              <strong className="font-semibold">
                Token {news.visit.token}: {news.visit.name}
              </strong>{' '}
              is checked in and now in {news.visit.doctor.name}&apos;s queue.{paidText(news.visit)}
            </>
          ) : (
            <>
              <strong className="font-semibold">{news.visit.name}</strong>:{paidText(news.visit)}
            </>
          )}
        </Alert>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 lg:flex-row lg:items-center">
          <div className="[&>label]:sm:w-full lg:w-80">
            <SearchInput
              key={searchKey}
              value={search}
              onChange={(value) => set({ search: value })}
              placeholder="Name, phone or booking ID"
            />
          </div>
          {doctorOptions.length > 1 && (
            <FilterSelect
              label="All doctors"
              value={doctorId}
              onChange={(value) => set({ doctor: value })}
              options={doctorOptions}
            />
          )}
          <div className="lg:ml-auto">
            {!search && (
              <SegmentedTabs
                label="Patients"
                value={tab}
                onChange={(value) => set({ show: value })}
                tabs={[
                  { value: 'arriving', label: `Not arrived${count('arriving')}`, icon: CalendarClock },
                  { value: 'in', label: `Checked in${count('in')}`, icon: Hourglass },
                  { value: 'done', label: `Done${count('done')}`, icon: CircleCheck },
                  { value: 'all', label: `All${count('all')}`, icon: LayoutList },
                ]}
              />
            )}
          </div>
        </div>
        {visits.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={search ? `Nobody found for “${search}”` : EMPTY[tab]}
              description={
                search
                  ? 'Check the spelling, or try the phone number. Someone without a booking today can be added with New walk-in.'
                  : undefined
              }
            />
          </div>
        ) : (
          <ul className={cn('divide-y divide-slate-100', dimmed && 'opacity-60')}>
            {visits.map((v) => (
              <VisitRow
                key={v.id}
                visit={v}
                today={data.date}
                busy={action.isPending}
                onCheckIn={() => checkIn(v)}
                onCollect={() => setPaying(v)}
                onUndo={() => undo(v)}
                onInvoice={() => invoice.mutate(v.id)}
              />
            ))}
          </ul>
        )}
      </section>
      <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
        <RefreshCw className="size-3.5" aria-hidden="true" />
        Updates by itself. Doctors see a patient as soon as you check them in.
      </p>

      <CollectPaymentDialog
        visit={paying}
        branchId={branchId}
        onClose={() => setPaying(null)}
        onPaid={(visit) => {
          setPaying(null);
          report(visit, 'payment');
        }}
      />
    </div>
  );
}

const EMPTY: Record<DeskTab, string> = {
  arriving: 'Everyone booked has arrived',
  in: 'Nobody is waiting',
  done: 'Nobody has been seen yet',
  all: 'No appointments today',
};

/** Who is seeing patients now and how long their queues are, to answer "how long will it take?". */
function DoctorStrip({ doctors }: { doctors: DeskDoctor[] }) {
  if (doctors.length === 0) return null;
  return (
    <section aria-label="Doctors today">
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {doctors.map((d) => (
          <li
            key={d.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">{d.name}</p>
              <p className="truncate text-xs text-slate-500">{d.department.name}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="tabular text-sm font-semibold text-slate-900">{d.waiting} waiting</p>
              <p className="tabular text-xs text-slate-500">
                {d.nowServing === null ? 'No one inside' : `Token ${d.nowServing} inside`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function VisitRow({
  visit: v,
  today,
  busy,
  onCheckIn,
  onCollect,
  onUndo,
  onInvoice,
}: {
  visit: DeskVisit;
  today: string;
  busy: boolean;
  onCheckIn: () => void;
  onCollect: () => void;
  onUndo: () => void;
  onInvoice: () => void;
}) {
  const state = VISIT_STATE[v.state];
  const inactive = v.state === 'cancelled' || v.state === 'missed';
  const more: ActionMenuItem[] = [
    ...(v.payment === 'paid' ? [{ label: 'Download invoice', icon: Download, onSelect: onInvoice }] : []),
    ...(v.canUndoCheckIn ? [{ label: 'Undo check-in', icon: Undo2, onSelect: onUndo }] : []),
  ];
  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3',
        // Fixed columns on a wide screen, so every row lines up.
        'lg:grid lg:grid-cols-[2.5rem_minmax(0,1.5fr)_minmax(0,1.2fr)_5.5rem_6.5rem_17rem]',
      )}
    >
      <span className="tabular inline-flex h-8 min-w-10 items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-1.5 font-mono text-sm font-semibold text-slate-700">
        <span className="sr-only">Token </span>
        {v.token}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className={cn('font-medium break-words', inactive ? 'text-slate-500' : 'text-slate-900')}>
          {v.name}
          <PriorityBadge priority={v.priority} />
        </p>
        <p className="text-xs break-words text-slate-500">
          {[v.phone, v.bookingNo, v.bookedUnder && `with ${v.bookedUnder}`].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="min-w-0 max-lg:basis-full max-lg:pl-14">
        <p className="text-sm break-words text-slate-700">{v.doctor.name}</p>
        <p className="text-xs text-slate-500">
          {v.date !== today && `${formatDate(v.date, { day: 'numeric', month: 'short' })}, `}
          {formatTimeOfDay(v.time)} · {v.department.name}
          {v.validUntil && (
            <span className="text-amber-700">
              {' '}
              · valid until {formatDate(v.validUntil, { day: 'numeric', month: 'short' })}
            </span>
          )}
        </p>
      </div>
      <span className="flex max-lg:pl-14">
        <ItemPaymentBadge status={v.payment === 'nothing_to_pay' ? 'waived' : v.payment} />
      </span>
      <Badge tone={state.tone} icon={state.icon}>
        {state.label}
      </Badge>
      <div
        className={cn(
          'flex items-center justify-end gap-2',
          // On a phone the buttons get their own line; the menu alone sits beside the status.
          canCollect(v) || v.canCheckIn ? 'max-lg:basis-full max-lg:pl-14' : 'max-lg:-my-2 max-lg:ml-auto',
        )}
      >
        {canCollect(v) && (
          <Button
            size="sm"
            variant="secondary"
            className="max-lg:flex-1"
            aria-label={`Collect ${formatCurrency(v.fee)} from ${v.name}`}
            onClick={onCollect}
          >
            <Wallet className="size-4" aria-hidden="true" />
            Collect {formatCurrency(v.fee)}
          </Button>
        )}
        {v.canCheckIn && (
          <Button
            size="sm"
            className="max-lg:flex-1"
            aria-label={`Check in ${v.name}`}
            disabled={busy}
            onClick={onCheckIn}
          >
            <UserCheck className="size-4" aria-hidden="true" />
            Check in
          </Button>
        )}
        {more.length > 0 && <ActionMenu label={`More actions for ${v.name}`} disabled={busy} items={more} />}
      </div>
    </li>
  );
}
