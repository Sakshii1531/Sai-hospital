import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

/** Titled white section used on dashboards: a header bar, then the content. */
export function Panel({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-lg border border-slate-200 bg-white', className)}>
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-slate-200 px-4 py-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
      <div className="px-4 py-2 [&>*:first-child]:border-t-0">{children}</div>
    </section>
  );
}
