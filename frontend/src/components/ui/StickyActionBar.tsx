import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

/**
 * A page's main action (confirm booking, order tests). On phones it is pinned just above the
 * bottom tab bar; on desktop it sits at the end of the content and sticks while scrolling.
 * Pages that use it should leave room with `pb-24 lg:pb-0`.
 */
export function StickyActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'fixed inset-x-0 bottom-(--tabbar-h) z-20 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[calc(0.75rem+var(--sticky-safe,env(safe-area-inset-bottom)))] backdrop-blur',
        'lg:sticky lg:bottom-4 lg:rounded-xl lg:border lg:pb-3 lg:shadow-lg',
        className,
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3">{children}</div>
    </div>
  );
}
