import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

export function PageHeader({
  title,
  description,
  actions,
  hideTitleOnMobile = false,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** The patient app's top bar already shows the title on phones. */
  hideTitleOnMobile?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1
          className={cn(
            'text-xl font-semibold tracking-tight text-slate-900',
            hideTitleOnMobile && 'sr-only lg:not-sr-only',
          )}
        >
          {title}
        </h1>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
