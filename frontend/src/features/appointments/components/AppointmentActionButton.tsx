import { Button, Tooltip } from '@/components/ui';
import { cn } from '@/lib/cn';

import type { AppointmentAction } from '../status';

/**
 * A front-desk status button with a hover hint. When the action isn't available yet it stays
 * visible and focusable (aria-disabled, not disabled) so the hint can say why.
 */
export function AppointmentActionButton({
  action,
  busy,
  onRun,
}: {
  action: AppointmentAction;
  busy?: boolean;
  onRun: () => void;
}) {
  const blocked = Boolean(action.blockedReason);
  return (
    <Tooltip content={action.blockedReason ?? action.hint}>
      <Button
        size="sm"
        variant={action.quiet ? 'ghost' : 'secondary'}
        aria-disabled={blocked || busy || undefined}
        className={cn(blocked && 'cursor-not-allowed opacity-50 hover:bg-transparent')}
        onClick={() => {
          if (!blocked && !busy) onRun();
        }}
      >
        {action.label}
      </Button>
    </Tooltip>
  );
}
