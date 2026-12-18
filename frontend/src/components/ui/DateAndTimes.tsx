import type { ReactNode } from 'react';

/** A calendar (first child) with that day's times: side by side where there is room, else stacked. */
export function DateAndTimes({ children }: { children: ReactNode }) {
  return (
    <div className="@container">
      <div className="grid gap-4 *:min-w-0 @3xl:grid-cols-[21rem_minmax(0,1fr)] @3xl:gap-8">{children}</div>
    </div>
  );
}
