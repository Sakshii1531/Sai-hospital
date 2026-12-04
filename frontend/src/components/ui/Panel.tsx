import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

/** Titled white card used for dashboard sections. */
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
    <section className={cn('rounded-2xl border border-slate-200 bg-white p-5', className)}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
