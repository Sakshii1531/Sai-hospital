import { AlarmClock, BellRing, Clock, Hourglass, Stethoscope, Users } from 'lucide-react';

import { useState } from 'react';

import { cn } from '@/lib/cn';
import { clockTime as clock } from '@/lib/format';
import type { Appointment, QueueStatus } from '@/types/api';

import { useQueueStatus } from '../api';
import { isLiveToday } from '../queue';

/** "until about 1:20 PM": when a consultation starting at `iso` would usually end. */
const usualEnd = (iso: string, slotMinutes: number) =>
  clock(new Date(Date.parse(iso) + slotMinutes * 60_000).toISOString());

function useLiveQueue(a: Appointment) {
  const live = isLiveToday(a);
  const query = useQueueStatus(a.id, { enabled: live });
  const q = query.data;
  return live && q && (q.phase === 'waiting' || q.phase === 'your_turn') ? q : undefined;
}

function PulseDot({ className }: { className?: string }) {
  return (
    <span className={cn('relative flex size-2', className)} aria-hidden="true">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60 motion-reduce:hidden" />
      <span className="relative inline-flex size-2 rounded-full bg-current" />
    </span>
  );
}

/**
 * How long "It's your turn, please go in" is shown after the doctor calls them. After that they are
 * taken to be in with the doctor (the app can't see them walk in), and the card says so.
 */
const GO_IN_MINUTES = 2;

/** "I'm in", tapped on this visit: remembered for the tab, so the card doesn't ask again. */
const insideKey = (id: string) => `with-doctor:${id}`;
const saidInside = (id: string) => {
  try {
    return sessionStorage.getItem(insideKey(id)) === '1';
  } catch {
    return false;
  }
};

/**
 * Called in by the doctor: first "It's your turn, please go in", then "You're with the doctor".
 * Already inside before that? "I'm in" says so at once.
 * A usual length and end, never a countdown: the patient shouldn't feel rushed. Once the usual
 * end has passed only the length is left.
 */
function YourTurn({
  a,
  q,
  compact,
  className,
}: {
  a: Appointment;
  q: QueueStatus;
  compact?: boolean;
  className?: string;
}) {
  const { startedAt, slotMinutes } = q;
  const [inside, setInside] = useState(() => saidInside(a.id));
  const running =
    startedAt && slotMinutes && Date.parse(startedAt) + slotMinutes * 60_000 > Date.parse(q.updatedAt);
  // Both times are the server's, so a wrong clock on the phone changes nothing.
  const goIn =
    !inside && (!startedAt || Date.parse(q.updatedAt) - Date.parse(startedAt) < GO_IN_MINUTES * 60_000);
  const imIn = () => {
    setInside(true);
    try {
      sessionStorage.setItem(insideKey(a.id), '1');
    } catch {
      // Storage switched off: the card still changes until the page is left.
    }
  };
  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-3 rounded-xl',
        goIn ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200',
        compact ? 'px-3 py-2.5' : 'p-4',
        className,
      )}
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-full',
          goIn ? 'bg-white/20' : 'bg-emerald-600 text-white',
        )}
      >
        {goIn ? (
          <BellRing className="size-5 motion-safe:animate-bounce" aria-hidden="true" />
        ) : (
          <Stethoscope className="size-5" aria-hidden="true" />
        )}
      </span>
      <div className="min-w-0">
        {goIn ? (
          <>
            <p className="font-semibold">It&apos;s your turn!</p>
            <p className="truncate text-sm text-emerald-50">
              {a.doctor.name} has called you in. Please go in.
            </p>
          </>
        ) : (
          <>
            <p className="font-semibold">You&apos;re with {a.doctor.name}</p>
            <p className="truncate text-sm text-emerald-800">Your consultation is in progress.</p>
          </>
        )}
        {slotMinutes && (
          <p
            className={cn(
              'mt-0.5 flex items-center gap-1.5 text-xs',
              goIn ? 'text-emerald-50' : 'text-emerald-800',
            )}
          >
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            Usually takes about {slotMinutes} min
            {running && `, until around ${usualEnd(startedAt, slotMinutes)}`}
          </p>
        )}
      </div>
      {goIn && (
        <button
          type="button"
          onClick={imIn}
          className="ml-auto shrink-0 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-emerald-700 shadow-sm hover:bg-emerald-50"
        >
          I&apos;m in
        </button>
      )}
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-lg bg-white px-2 py-2 text-center ring-1 ring-brand-100">
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p
        className={cn(
          'tabular text-lg leading-tight font-bold',
          strong ? 'text-brand-700' : 'text-slate-900',
        )}
      >
        {value}
      </p>
    </div>
  );
}

const aheadText = (q: QueueStatus) =>
  q.ahead === 0 ? "You're next" : `${q.ahead} ${q.ahead === 1 ? 'person' : 'people'} ahead`;

/**
 * Their time has come and they have not checked in. No estimate then (it would only slide along
 * with the clock): the deadline to check in, after which the visit is marked missed.
 */
const isLate = (q: QueueStatus) => !q.checkedIn && q.checkInBy !== null && q.expectedAt === null;

/**
 * Today's live queue for a patient's visit: who the doctor is seeing, how many are ahead and
 * when they'll likely be called. Refreshes every 30 seconds. Renders nothing on other days.
 */
export function LiveQueue({ appointment: a, className }: { appointment: Appointment; className?: string }) {
  const q = useLiveQueue(a);
  if (!q) return null;
  if (q.phase === 'your_turn') return <YourTurn a={a} q={q} className={className} />;

  return (
    <section
      aria-label="Live queue"
      className={cn('rounded-xl bg-brand-50/70 p-3.5 ring-1 ring-brand-100', className)}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-brand-800">
          <PulseDot className="text-emerald-500" />
          Live queue
        </p>
        <p className="text-[11px] text-slate-500">Updated {clock(q.updatedAt)}</p>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Now serving" value={q.nowServingToken === null ? '—' : `#${q.nowServingToken}`} />
        <Stat label="Your token" value={`#${q.token}`} strong />
        <Stat label="Ahead of you" value={String(q.ahead ?? 0)} />
      </div>
      {q.expectedAt && (
        <p className="mt-3 flex items-center gap-2 text-sm text-slate-700">
          <Hourglass className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
          <span>
            {aheadText(q)} · expected around <strong className="font-semibold">{clock(q.expectedAt)}</strong>
          </span>
        </p>
      )}
      {q.expectedAt && q.slotMinutes && (
        <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-700">
          <Clock className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
          <span>
            Your consultation: about {q.slotMinutes} min, until around {usualEnd(q.expectedAt, q.slotMinutes)}
          </span>
        </p>
      )}
      {q.expectedAt && (
        <p className="mt-1.5 text-xs text-slate-500">Times are estimates and can change with the queue.</p>
      )}
      {isLate(q) && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2.5 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200"
        >
          <AlarmClock className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p>
              Your time was <strong className="font-semibold">{clock(a.startsAt)}</strong>. Please check in at
              the reception by <strong className="font-semibold">{clock(q.checkInBy!)}</strong> to keep your
              booking.
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              After that it is marked missed. You can then still pick a new time, or walk in, while the
              booking is valid.
            </p>
          </div>
        </div>
      )}
      {!q.checkedIn && !isLate(q) && (
        <p className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
          <Users className="size-3.5 shrink-0" aria-hidden="true" />
          {q.checkInBy
            ? `Check in at the reception when you arrive, by ${clock(q.checkInBy)} at the latest.`
            : 'Check in at the reception when you arrive.'}
        </p>
      )}
    </section>
  );
}

/** One line of the live queue, for home screens. */
export function LiveQueueLine({
  appointment: a,
  className,
}: {
  appointment: Appointment;
  className?: string;
}) {
  const q = useLiveQueue(a);
  if (!q) return null;
  if (q.phase === 'your_turn') return <YourTurn a={a} q={q} compact />;
  return (
    <p
      className={cn(
        'flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800',
        className,
      )}
    >
      <PulseDot className="text-emerald-500" />
      <span className="truncate">
        {isLate(q) ? (
          `Check in at the reception by ${clock(q.checkInBy!)}`
        ) : (
          <>
            {q.nowServingToken !== null && `Now serving #${q.nowServingToken} · `}
            {aheadText(q)}
            {q.expectedAt && ` · ~${clock(q.expectedAt)}`}
          </>
        )}
      </span>
    </p>
  );
}
