import { Star } from 'lucide-react';

import { EmptyState, QueryState } from '@/components/feedback';
import { Modal } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import type { Appointment, Doctor } from '@/types/api';

import { useDoctorRatings } from '../api';

const MODE_LABEL: Record<Appointment['mode'], string> = {
  in_person: 'Hospital visit',
  video: 'Video',
  home_visit: 'Home visit',
};

/** Stars out of five; a fraction of the average shows as the nearest whole star. */
function Stars({ rating, size = 'size-4' }: { rating: number; size?: string }) {
  const filled = Math.round(rating);
  return (
    <span role="img" aria-label={`${rating} out of 5`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(size, i <= filled ? 'fill-amber-400 text-amber-400' : 'text-slate-300')}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

/** The Doctors list's rating cell: average and count, opening the comments. */
export function RatingCell({
  summary,
  onOpen,
}: {
  summary?: { average: number; count: number };
  onOpen: () => void;
}) {
  if (!summary) return <span className="text-sm text-slate-400">No ratings yet</span>;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex flex-col items-start gap-0.5 rounded text-left hover:opacity-80"
    >
      <span className="flex items-center gap-1.5">
        <Stars rating={summary.average} size="size-3.5" />
        <span className="text-sm font-medium text-slate-900">{summary.average.toFixed(1)}</span>
      </span>
      <span className="text-xs text-brand-700 hover:underline">
        {summary.count} {summary.count === 1 ? 'rating' : 'ratings'}
      </span>
    </button>
  );
}

/** A doctor's newest ratings, with the patients' comments: for the hospital only. */
export function DoctorRatingsModal({ doctor, onClose }: { doctor: Doctor | undefined; onClose: () => void }) {
  const query = useDoctorRatings(doctor?.id);
  return (
    <Modal open={Boolean(doctor)} onClose={onClose} title={`Ratings: ${doctor?.name ?? ''}`} size="lg">
      <QueryState
        query={query}
        isEmpty={(d) => d.count === 0}
        empty={<EmptyState title="No ratings yet" description="Patients rate a visit once it is done." />}
      >
        {(data) => (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-3xl font-semibold text-slate-900">{data.average.toFixed(1)}</span>
              <div>
                <Stars rating={data.average} />
                <p className="text-xs text-slate-500">
                  {data.count} {data.count === 1 ? 'rating' : 'ratings'} · only the hospital sees these
                </p>
              </div>
            </div>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {data.items.map((a) => (
                <li key={a.id} className="space-y-1 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Stars rating={a.feedback?.rating ?? 0} size="size-3.5" />
                    <span className="text-xs text-slate-500">
                      {MODE_LABEL[a.mode]} ·{' '}
                      {formatDate(a.date, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  <p className="break-words whitespace-pre-wrap text-slate-800">
                    {a.feedback?.comment ?? <span className="text-slate-500">No comment.</span>}
                  </p>
                  <p className="text-xs text-slate-500">{a.forMember?.name ?? a.patient.name}</p>
                </li>
              ))}
            </ul>
            {data.count > data.items.length && (
              <p className="text-xs text-slate-500">Showing the newest {data.items.length}.</p>
            )}
          </div>
        )}
      </QueryState>
    </Modal>
  );
}
