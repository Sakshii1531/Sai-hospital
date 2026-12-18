import type { ReactNode } from 'react';

import { useIsAppMode } from '@/hooks/use-installed-app';
import { cn } from '@/lib/cn';

/**
 * A page's title, intro and actions. In the mobile app the title is a large, bold heading (the
 * app bar shows a small copy once it scrolls away, iOS style).
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  const isAppMode = useIsAppMode();
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1
          className={cn(
            'font-semibold tracking-tight text-slate-900',
            isAppMode ? 'text-[26px] leading-tight max-lg:font-bold' : 'text-xl',
          )}
        >
          {title}
        </h1>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 max-md:has-[.filter-bar]:w-full max-md:[&>.filter-bar]:w-full">
          {actions}
        </div>
      )}
    </div>
  );
}
