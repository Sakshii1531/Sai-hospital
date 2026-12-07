import { BellRing, Hourglass, Users } from 'lucide-react';

import { cn } from '@/lib/cn';
import { formatDate, formatTimeOfDay } from '@/lib/format';
import type { Appointment, QueueStatus } from '@/types/api';

import { useQueueStatus } from '../api';
import { isLiveToday } from '../queue';

/** "10:50 AM" in hospital time, from an ISO instant. */
const clock = (iso: string) =>
  formatTimeOfDay(formatDate(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));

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

function YourTurn({ a, compact }: { a: Appointment; compact?: boolean }) {
  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-3 rounded-xl bg-emerald-600 text-white',
        compact ? 'px-3 py-2.5' : 'p-4',
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/20">
        <BellRing className="size-5 motion-safe:animate-bounce" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="font-semibold">It&apos;s your turn!</p>
        <p className="truncate text-sm text-emerald-50">Please go in to see {a.doctor.name}.</p>
      </div>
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
 * Today's live queue for a patient's visit: who the doctor is seeing, how many are ahead and
 * when they'll likely be called. Refreshes every 30 seconds. Renders nothing on other days.
 */
export function LiveQueue({ appointment: a, className }: { appointment: Appointment; className?: string }) {
  const q = useLiveQueue(a);
  if (!q) return null;
  if (q.phase === 'your_turn') return <YourTurn a={a} />;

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
      {!q.checkedIn && (
        <p className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
          <Users className="size-3.5 shrink-0" aria-hidden="true" />
          Check in at the reception when you arrive.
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
  if (q.phase === 'your_turn') return <YourTurn a={a} compact />;
  return (
    <p
      className={cn(
        'flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800',
        className,
      )}
    >
      <PulseDot className="text-emerald-500" />
      <span className="truncate">
        {q.nowServingToken !== null && `Now serving #${q.nowServingToken} · `}
        {aheadText(q)}
        {q.expectedAt && ` · ~${clock(q.expectedAt)}`}
      </span>
    </p>
  );
}
