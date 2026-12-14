import { Video } from 'lucide-react';

import { Badge } from '@/components/ui';
import type { Appointment } from '@/types/api';

/** Marks an online video consultation among the hospital visits. */
export function VideoTag({ className }: { className?: string }) {
  return (
    <Badge tone="info" icon={Video} className={className}>
      Video call
    </Badge>
  );
}

/** A visit's queue token. Video calls have no place in the clinic's queue: a camera instead. */
export function TokenTag({ appointment: a }: { appointment: Pick<Appointment, 'token' | 'mode'> }) {
  const isVideo = a.mode === 'video';
  return (
    <span
      title={isVideo ? 'Video call: no queue token' : `Token ${a.token}`}
      className={
        isVideo
          ? 'inline-flex h-7 min-w-9 shrink-0 items-center justify-center rounded border border-sky-200 bg-sky-50 px-1.5 text-sky-700'
          : 'tabular inline-flex h-7 min-w-9 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 px-1.5 font-mono text-xs font-medium text-slate-700'
      }
    >
      {isVideo ? <Video className="size-4" role="img" aria-label="Video call" /> : a.token}
    </span>
  );
}
