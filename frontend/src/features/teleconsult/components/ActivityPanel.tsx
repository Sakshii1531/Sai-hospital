import { Panel } from '@/components/ui';
import { formatDate } from '@/lib/format';
import type { Consultation } from '@/types/api';

import { eventLabel } from '../status';

/** What happened to a consultation, oldest first. The server leaves notes out for patients. */
export function ActivityPanel({ consultation: c }: { consultation: Consultation }) {
  if (!c.events?.length) return null;
  return (
    <Panel title="Activity">
      <ol className="space-y-1.5 py-2 text-sm">
        {c.events.map((e, i) => (
          <li key={i} className="flex gap-3">
            <span className="w-28 shrink-0 text-xs text-slate-500">
              {formatDate(e.at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
            </span>
            <span className="text-slate-800">
              {eventLabel(e.type, c.paymentState)}
              {c.patient && <span className="text-slate-500"> · {e.by}</span>}
              {e.note && <span className="block text-xs text-slate-500">{e.note}</span>}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
