import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { cn } from '@/lib/cn';

/** A row of figures in one bordered strip, divided by hairlines (not a card per number). */
export function StatGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn('grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200', className)}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  note,
  to,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** Makes the figure a link to the page behind it. */
  to?: string;
}) {
  const body = (
    <>
      <p className="text-[13px] text-slate-500">{label}</p>
      <p className="tabular mt-1 text-xl font-semibold tracking-tight text-slate-900">{value}</p>
      {note && <p className="mt-0.5 truncate text-xs text-slate-500">{note}</p>}
    </>
  );
  const className = 'block bg-white px-4 py-3';
  return to ? (
    <Link to={to} className={cn(className, 'transition-colors hover:bg-slate-50')}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
