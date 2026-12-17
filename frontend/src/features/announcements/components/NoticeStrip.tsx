import { ChevronLeft, ChevronRight, Megaphone } from 'lucide-react';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/cn';

import { useLiveAnnouncements } from '../api';
import { CtaLink } from './CtaLink';

/** How long each notice stays before the next one (when there are several). */
const ROTATE_MS = 6000;

const isUrgent = (badge?: string) => /urgent|alert|important|closed/i.test(badge ?? '');

/**
 * Active announcements (Admin › Announcements & offers) in a slim strip under the header: one at
 * a time, rotating when there are several. Renders nothing when none are live.
 */
export function NoticeStrip({ branchId, className }: { branchId?: string; className?: string }) {
  const { data: notices = [] } = useLiveAnnouncements('announcement', branchId);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = notices.length;

  useEffect(() => {
    if (count < 2 || paused) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  if (count === 0) return null;
  const notice = notices[index % count]!;
  const urgent = isUrgent(notice.badge);
  const step = (by: number) => setIndex((i) => (i + by + count) % count);

  return (
    <div
      role="region"
      aria-label="Announcements"
      aria-roledescription="notice"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        'text-white',
        urgent ? 'bg-gradient-to-r from-red-600 to-red-700' : 'bg-gradient-to-r from-brand-700 to-brand-800',
        className,
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2.5 px-4 py-2 text-[13px] sm:px-6 sm:text-sm lg:px-8">
        <Megaphone className="size-4 shrink-0 opacity-90" aria-hidden="true" />
        {notice.badge && (
          <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase">
            {notice.badge}
          </span>
        )}
        <p className="min-w-0 flex-1 truncate" aria-live="polite">
          <span className="font-semibold">{notice.title}</span>
          {notice.description && (
            <span className="hidden text-white/85 sm:inline"> · {notice.description}</span>
          )}
        </p>
        {notice.ctaLink && (
          <CtaLink
            to={notice.ctaLink}
            className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold whitespace-nowrap hover:bg-white/25"
          >
            {notice.ctaLabel || 'Learn more'}
          </CtaLink>
        )}
        {count > 1 && (
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              aria-label="Previous announcement"
              onClick={() => step(-1)}
              className="rounded-full p-1 hover:bg-white/15"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <span className="hidden text-[11px] tabular-nums opacity-80 sm:inline">
              {(index % count) + 1}/{count}
            </span>
            <button
              type="button"
              aria-label="Next announcement"
              onClick={() => step(1)}
              className="rounded-full p-1 hover:bg-white/15"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
