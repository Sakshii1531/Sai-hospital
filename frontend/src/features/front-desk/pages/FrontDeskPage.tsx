import {
  CalendarClock,
  CircleCheck,
  Hourglass,
  LayoutList,
  RefreshCw,
  ScanQrCode,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';

import { FilterSelect, SearchInput } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, PageHeader, SegmentedTabs, Stat, StatGroup } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import type { DeskArrival, DeskDoctor, DeskPart, Schemas } from '@/types/api';

import {
  useDeskAction,
  useDeskBranches,
  useDeskDoctors,
  useDeskInvoice,
  useDeskRefund,
  useDeskToday,
} from '../api';
import { ArrivalDetailsDialog } from '../components/ArrivalDetailsDialog';
import { ArrivalRow } from '../components/ArrivalRow';
import { CollectPaymentDialog } from '../components/CollectPaymentDialog';
import { ScanDialog } from '../components/ScanDialog';
import { WalkInDialog } from '../components/WalkInDialog';
import { DESK_TABS, hasInvoice, inTab, justCheckedIn, testCount, type DeskTab } from '../desk';

/**
 * The reception of one branch, today: who is coming, checking them in, taking what is due, and
 * booking people who walk in. A doctor visit and lab tests booked together are one row with one
 * "Check in". It holds nothing clinical; checked-in patients appear in their doctor's queue ("My
 * patients") and in the "Lab queue" by themselves.
 */
/** /admin/front-desk: the desk of the first branch the account may work (the reception's own). */
export function FrontDeskHome() {
  const branches = useDeskBranches();
  return (
    <QueryState
      query={branches}
      isEmpty={(list) => list.length === 0}
      empty={<EmptyState title="No branch is open" description="Add or reopen a branch in Branches." />}
    >
      {(list) => <Navigate to={deskPath(list[0]!.id)} replace />}
    </QueryState>
  );
}

const deskPath = (branchId: string) => `/admin/front-desk/${branchId}`;

/**
 * The desk of the branch in the address. Administrators may open any branch's (each is a
 * subsection of Front desk in the sidebar); the reception always works at its account's own.
 */
export function FrontDeskPage() {
  const { branchId = '' } = useParams();
  const navigate = useNavigate();
  const { get, set } = useListParams();
  const branches = useDeskBranches().data ?? [];
  const search = get('search');
  const today = useDeskToday(branchId, orUndefined(search));
  const [walkIn, setWalkIn] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [booked, setBooked] = useState<DeskArrival | null>(null);

  // The server answers for the account's own branch when it may not open another: show that one's address.
  const shownBranch = today.data?.branch.id;
  if (shownBranch && shownBranch !== branchId) return <Navigate to={deskPath(shownBranch)} replace />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={today.data ? `Front desk — ${today.data.branch.name}` : 'Front desk'}
        description={
          today.data
            ? `Today's patients · ${formatDate(today.data.date, { weekday: 'long', day: 'numeric', month: 'long' })}`
            : "Today's patients at the branch"
        }
        actions={
          <div className="filter-bar flex flex-wrap items-center gap-2">
            {branches.length > 1 && (
              <select
                aria-label="Branch"
                value={branchId}
                onChange={(e) => navigate(deskPath(e.target.value))}
                className="h-10 rounded-md border border-slate-300 bg-white px-2.5 text-sm shadow-xs lg:h-9"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            <Button variant="secondary" onClick={() => setScanning(true)} disabled={!today.data}>
              <ScanQrCode className="size-4" aria-hidden="true" />
              Scan QR
            </Button>
            <Button onClick={() => setWalkIn(true)} disabled={!today.data}>
              <UserPlus className="size-4" aria-hidden="true" />
              New walk-in
            </Button>
          </div>
        }
      />
      <QueryState query={today}>
        {(data) => (
          <Desk
            key={data.branch.id}
            data={data}
            branchId={branchId}
            dimmed={today.isPlaceholderData}
            booked={booked}
            clearBooked={() => setBooked(null)}
          />
        )}
      </QueryState>
      <WalkInDialog
        open={walkIn}
        branchId={branchId}
        onClose={() => setWalkIn(false)}
        onBooked={(arrival) => {
          setWalkIn(false);
          setBooked(arrival);
          set({ search: undefined });
        }}
      />
      <ScanDialog
        open={scanning}
        onClose={() => setScanning(false)}
        onScan={(text) => {
          setScanning(false);
          set({ search: text });
        }}
      />
    </div>
  );
}

type News = { arrival: DeskArrival } & (
  { what: 'check-in'; parts: DeskPart[] } | { what: 'payment' | 'refund'; amount: number }
);

/** Where the parts just checked in are now waiting. */
function checkedInText({ visit, lab }: DeskArrival, parts: DeskPart[]) {
  const places = [
    visit && parts.includes('visit') && `Token ${visit.token} in ${visit.doctor.name}'s queue`,
    lab &&
      parts.includes('lab') &&
      `${lab.ticketNo ? `Lab ticket ${lab.ticketNo}` : 'At the lab'} for ${testCount(lab.tests)}`,
  ].filter(Boolean);
  return `is checked in. ${places.join(' · ')}.`;
}

function Desk({
  data,
  branchId,
  dimmed,
  booked,
  clearBooked,
}: {
  data: Schemas['DeskToday'];
  branchId?: string;
  dimmed: boolean;
  /** The walk-in just booked. */
  booked: DeskArrival | null;
  clearBooked: () => void;
}) {
  const { get, set } = useListParams();
  const doctors = useDeskDoctors(branchId);
  const action = useDeskAction(branchId);
  const invoice = useDeskInvoice(branchId);
  const refund = useDeskRefund(branchId);
  const [paying, setPaying] = useState<DeskArrival | null>(null);
  const [viewing, setViewing] = useState<DeskArrival | null>(null);
  /** What was just done, to say so. */
  const [done, setDone] = useState<News | null>(null);
  const news: News | null = booked ? { arrival: booked, what: 'check-in', parts: ['visit'] } : done;

  // A late check-in can't be taken back: the old slot is gone.
  const undoable =
    news?.what === 'check-in' ? news.parts.filter((part) => news.arrival[part]?.canUndoCheckIn) : [];

  const { summary: s } = data;
  const search = get('search');
  const tab = DESK_TABS.find((t) => t === get('show')) ?? 'arriving';
  const doctorId = get('doctor');
  const listed = data.arrivals.filter(
    (a) => !doctorId || (doctorId === NO_DOCTOR ? !a.visit : a.visit?.doctor.id === doctorId),
  );
  // A search looks everywhere: whoever is at the desk may be in any of the lists.
  const arrivals = search ? listed : listed.filter((a) => inTab(tab, a));
  const count = (t: DeskTab) => (search ? '' : ` (${listed.filter((a) => inTab(t, a)).length})`);
  const byDoctor = new Map(
    data.arrivals.flatMap((a) => (a.visit ? [[a.visit.doctor.id, a.visit.doctor.name]] : [])),
  );
  const doctorOptions = [
    ...[...byDoctor].map(([value, label]) => ({ value, label })),
    ...(data.arrivals.some((a) => !a.visit) ? [{ value: NO_DOCTOR, label: 'Lab tests only' }] : []),
  ];
  const busy = action.isPending || refund.isPending;

  const report = (latest: News) => {
    clearBooked();
    setDone(latest);
  };
  const checkIn = (a: DeskArrival, parts?: DeskPart[]) =>
    action.mutate(
      { id: a.id, action: 'check-in', parts },
      {
        onSuccess: (arrival) => report({ arrival, what: 'check-in', parts: justCheckedIn(a, arrival) }),
      },
    );
  const undo = (a: DeskArrival, parts?: DeskPart[]) =>
    action.mutate(
      { id: a.id, action: 'undo-check-in', parts },
      {
        onSuccess: () => {
          clearBooked();
          setDone(null);
        },
      },
    );
  const giveBack = (a: DeskArrival) => {
    const amount = formatCurrency(a.refundDue);
    if (window.confirm(`Have you handed ${amount} back to ${a.name}? This records it as returned.`))
      refund.mutate(a.id, {
        onSuccess: (arrival) => report({ arrival, what: 'refund', amount: a.refundDue }),
      });
  };
  const error = action.error ?? refund.error ?? invoice.error;

  return (
    <div className="space-y-5">
      <StatGroup className="grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 max-xl:[&>*:last-child]:col-span-2">
        <Stat label="Today" value={s.total} note="Bookings" />
        <Stat label="Not arrived" value={s.expected} note="Booked" />
        <Stat label="Waiting" value={s.waiting} note="For a doctor" />
        <Stat label="At the lab" value={s.atLab} note="For their sample" />
        <Stat label="With doctor" value={s.withDoctor} note="Right now" />
        <Stat label="Done" value={s.done} note="Finished today" />
        <Stat
          label="To collect"
          value={s.unpaid}
          note={s.unpaid === 1 ? 'Unpaid booking' : 'Unpaid bookings'}
        />
      </StatGroup>

      <DoctorStrip doctors={doctors.data ?? []} />

      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
      {news && (
        <Alert
          tone="success"
          action={
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              {news.what === 'check-in' && news.arrival.due > 0 && (
                <Button size="sm" onClick={() => setPaying(news.arrival)}>
                  Collect {formatCurrency(news.arrival.due)}
                </Button>
              )}
              {hasInvoice(news.arrival) && (
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={invoice.isPending}
                  onClick={() => invoice.mutate(news.arrival.id)}
                >
                  Invoice
                </Button>
              )}
              {news.what === 'check-in' && !booked && undoable.length > 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => undo(news.arrival, undoable)}
                >
                  Undo
                </Button>
              )}
            </div>
          }
        >
          <strong className="font-semibold">{news.arrival.name}</strong>{' '}
          {news.what === 'check-in' && checkedInText(news.arrival, news.parts)}
          {news.what === 'payment' && `paid ${formatCurrency(news.amount)}.`}
          {news.what === 'refund' && `got ${formatCurrency(news.amount)} back.`}
          {news.what !== 'refund' &&
            news.arrival.due > 0 &&
            ` ${formatCurrency(news.arrival.due)} is still to be paid.`}
          {booked?.visit?.payment === 'paid' && ` ${formatCurrency(booked.visit.fee)} received.`}
        </Alert>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-3 lg:flex-row lg:items-center">
          <div className="[&>label]:sm:w-full lg:w-80">
            <SearchInput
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
        {arrivals.length === 0 ? (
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
            {arrivals.map((a) => (
              <ArrivalRow
                key={a.id}
                arrival={a}
                today={data.date}
                busy={busy}
                onView={() => setViewing(a)}
                onCheckIn={(parts) => checkIn(a, parts)}
                onCollect={() => setPaying(a)}
                onUndo={(parts) => undo(a, parts)}
                onGiveBack={() => giveBack(a)}
                onInvoice={() => invoice.mutate(a.id)}
              />
            ))}
          </ul>
        )}
      </section>
      <p className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
        <RefreshCw className="size-3.5" aria-hidden="true" />
        Updates by itself. Doctors and the lab see a patient as soon as you check them in.
      </p>

      <ArrivalDetailsDialog
        arrival={viewing}
        branchId={branchId}
        onClose={() => setViewing(null)}
        busy={busy}
        onCheckIn={(a) => {
          setViewing(null);
          checkIn(a);
        }}
        onCollect={(a) => {
          setViewing(null);
          setPaying(a);
        }}
        onGiveBack={(a) => {
          setViewing(null);
          giveBack(a);
        }}
        onInvoice={(a) => invoice.mutate(a.id)}
      />
      <CollectPaymentDialog
        arrival={paying}
        branchId={branchId}
        onClose={() => setPaying(null)}
        onPaid={(arrival, amount) => {
          setPaying(null);
          report({ arrival, what: 'payment', amount });
        }}
      />
    </div>
  );
}

/** The doctor filter's choice for bookings without a doctor visit. */
const NO_DOCTOR = 'none';

const EMPTY: Record<DeskTab, string> = {
  arriving: 'Everyone booked has arrived',
  in: 'Nobody is waiting',
  done: 'Nobody has been seen yet',
  all: 'No bookings today',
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
