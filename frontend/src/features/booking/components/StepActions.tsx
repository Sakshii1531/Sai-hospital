import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button, StickyActionBar } from '@/components/ui';

/** Back and the step's main button, with a line of what is chosen so far. */
export function StepActions({
  summary,
  onBack,
  onNext,
  next = 'Continue',
  disabled,
  isLoading,
}: {
  summary?: ReactNode;
  onBack?: () => void;
  onNext: () => void;
  next?: ReactNode;
  disabled?: boolean;
  isLoading?: boolean;
}) {
  return (
    <StickyActionBar>
      {onBack && (
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back
        </Button>
      )}
      <div className="min-w-0 flex-1 text-sm text-slate-600">{summary}</div>
      <Button onClick={onNext} disabled={disabled} isLoading={isLoading}>
        {next}
        {next === 'Continue' && <ArrowRight className="size-4" aria-hidden="true" />}
      </Button>
    </StickyActionBar>
  );
}
