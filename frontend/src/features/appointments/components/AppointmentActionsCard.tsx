import { Wallet } from 'lucide-react';

import { Alert, Button, type ActionMenuItem } from '@/components/ui';

import type { AppointmentAction } from '../status';

/**
 * Phones: the table row's actions, shown inside the appointment's details instead. Plain buttons,
 * with the reason written out when one can't be used yet (there is no hover on a phone).
 */
export function AppointmentActionsCard({
  actions,
  more,
  onRun,
  onTakePayment,
  busy,
  error,
}: {
  actions: AppointmentAction[];
  /** What the table keeps in its "⋯" menu. */
  more: ActionMenuItem[];
  onRun: (status: AppointmentAction['status']) => void;
  /** Set while the fee can be taken at the counter. */
  onTakePayment?: () => void;
  busy: boolean;
  error?: string;
}) {
  if (!onTakePayment && !actions.length && !more.length) return null;
  const blocked = [...actions, ...more].filter((item) => item.blockedReason);
  return (
    <section aria-label="Actions" className="space-y-3">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid grid-cols-2 gap-2">
        {onTakePayment && (
          <Button onClick={onTakePayment} disabled={busy}>
            <Wallet className="size-4" aria-hidden="true" />
            Take payment
          </Button>
        )}
        {actions.map((action) => (
          <Button
            key={action.status}
            variant={onTakePayment ? 'secondary' : 'primary'}
            disabled={busy || Boolean(action.blockedReason)}
            onClick={() => onRun(action.status)}
          >
            {action.label}
          </Button>
        ))}
        {more.map(({ label, icon: Icon, onSelect, blockedReason, danger }) => (
          <Button
            key={label}
            variant="secondary"
            disabled={busy || Boolean(blockedReason)}
            className={danger ? 'text-red-700' : undefined}
            onClick={onSelect}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </Button>
        ))}
      </div>
      {blocked.length > 0 && (
        <ul className="space-y-1 text-xs text-slate-500">
          {blocked.map((item) => (
            <li key={item.label}>
              <span className="font-medium text-slate-700">{item.label}:</span> {item.blockedReason}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
