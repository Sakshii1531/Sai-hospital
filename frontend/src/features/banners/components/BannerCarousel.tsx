import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import type { Banner } from '@/types/api';

import { usePublicBanners } from '../api';

const AUTOPLAY_MS = 5000;
/** After the user swipes or taps, wait this long before auto-advancing again. */
const RESUME_AFTER_MS = 8000;

/** Scrolls the track so slide `index` is in view. */
function scrollToSlide(track: HTMLElement | null, index: number) {
  const slide = track?.children[index] as HTMLElement | undefined;
  if (!track || !slide) return;
  track.scrollTo({ left: slide.offsetLeft - track.offsetLeft, behavior: 'smooth' });
}

/** A slide's tap target: a page of this app, an outside site (new tab), or nothing. */
function SlideLink({ link, label, children }: { link?: string; label: string; children: ReactNode }) {
  const className = 'block size-full';
  if (!link) return <div className={className}>{children}</div>;
  if (link.startsWith('/')) {
    return (
      <Link to={link} aria-label={label} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" aria-label={label} className={className}>
      {children}
    </a>
  );
}

function Slide({ banner, index, total }: { banner: Banner; index: number; total: number }) {
  const label = banner.title ?? `Offer ${index + 1} of ${total}`;
  const hasCaption = Boolean(banner.title || banner.subtitle);
  return (
    <div className="relative aspect-[2/1] overflow-hidden rounded-2xl bg-slate-200 shadow-sm ring-1 ring-slate-900/5">
      <SlideLink link={banner.link} label={label}>
        <img
          src={mediaUrl(banner.imageUrl)}
          alt={hasCaption ? '' : label}
          loading={index === 0 ? 'eager' : 'lazy'}
          draggable={false}
          className="size-full object-cover"
        />
        {hasCaption && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent px-4 pt-10 pb-3.5 text-white">
            {banner.title && (
              <p className="line-clamp-1 text-base font-semibold drop-shadow-sm">{banner.title}</p>
            )}
            {banner.subtitle && <p className="line-clamp-1 text-xs text-white/85">{banner.subtitle}</p>}
          </div>
        )}
      </SlideLink>
    </div>
  );
}

/**
 * The mobile app's home-screen banner carousel (managed in Admin › Home banners). Swipe between
 * slides; it also advances on its own every few seconds, pausing while touched, while the app is
 * in the background, and for people who prefer reduced motion. Shows nothing when there are no
 * active banners.
 */
export function BannerCarousel({ className }: { className?: string }) {
  const { data: banners, isPending } = usePublicBanners();
  const trackRef = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const pausedUntil = useRef(0);
  const count = banners?.length ?? 0;

  // Which slide is showing, from the scroll position (swipes and auto-advance alike).
  const onScroll = () => {
    const track = trackRef.current;
    const first = track?.children[0] as HTMLElement | undefined;
    if (!track || !first) return;
    const step = first.offsetWidth + parseFloat(getComputedStyle(track).columnGap || '0');
    const index = Math.min(count - 1, Math.max(0, Math.round(track.scrollLeft / step)));
    activeRef.current = index;
    setActive(index);
  };

  useEffect(() => {
    if (count < 2) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil.current) return;
      // The scroll event then updates the dots.
      scrollToSlide(trackRef.current, (activeRef.current + 1) % count);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [count]);

  const pause = () => {
    pausedUntil.current = Date.now() + RESUME_AFTER_MS;
  };

  if (isPending) {
    return (
      <div className={cn('px-4', className)} aria-hidden="true">
        <div className="aspect-[2/1] animate-pulse rounded-2xl bg-slate-200/80" />
      </div>
    );
  }
  if (!banners || count === 0) return null;

  return (
    <section aria-roledescription="carousel" aria-label="Offers and updates" className={className}>
      <ul
        ref={trackRef}
        onScroll={onScroll}
        onPointerDown={pause}
        onTouchStart={pause}
        onFocus={pause}
        className="flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {banners.map((banner, index) => (
          <li
            key={banner.id}
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${count}`}
            className="w-full shrink-0 snap-center snap-always"
          >
            <Slide banner={banner} index={index} total={count} />
          </li>
        ))}
      </ul>
      {count > 1 && (
        <div className="mt-2.5 flex justify-center gap-1.5">
          {banners.map((banner, index) => (
            <button
              key={banner.id}
              type="button"
              aria-label={`Show slide ${index + 1}`}
              aria-current={index === active ? 'true' : undefined}
              onClick={() => {
                pause();
                scrollToSlide(trackRef.current, index);
              }}
              className="flex h-4 items-center"
            >
              <span
                className={cn(
                  'block h-1.5 rounded-full transition-all duration-300',
                  index === active ? 'w-5 bg-brand-600' : 'w-1.5 bg-slate-300',
                )}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
