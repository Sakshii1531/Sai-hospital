import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { Container } from '@/layouts/SiteLayout';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import type { Banner } from '@/types/api';

import { BANNER_PHONE, BANNER_WIDE, usePublicBanners } from '../api';
import { BannerPicture } from './BannerPicture';

/** Edge to edge at every width; its height follows. Phones 3:2, tablets and up 2:1 (see BANNER_*). */
const FRAME = 'aspect-[3/2] w-full sm:aspect-[2/1]';
/**
 * On the desktop home page: slimmer, so it doesn't outweigh the hero above. Pictures still fill it,
 * cut at the bottom: 2:1 ones by a fifth, 3:2 ones by two fifths.
 */
const DESKTOP_FRAME = { className: 'aspect-[5/2] w-full', ratio: 5 / 2, maxCut: 0.41 };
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

function Slide({
  banner,
  index,
  total,
  frame,
  ratio,
  maxCut,
  mobile = false,
}: {
  banner: Banner;
  index: number;
  total: number;
  /** Classes that size the frame, and its width ÷ height. */
  frame: string;
  ratio: number;
  maxCut?: number;
  /** Prefer the banner's phone picture. */
  mobile?: boolean;
}) {
  const label = banner.title ?? `Offer ${index + 1} of ${total}`;
  const hasCaption = Boolean(banner.title || banner.subtitle);
  return (
    <div className={cn('relative overflow-hidden', frame)}>
      <SlideLink link={banner.link} label={label}>
        <BannerPicture
          src={mediaUrl((mobile && banner.mobileImageUrl) || banner.imageUrl)}
          frameRatio={ratio}
          maxCut={maxCut}
          alt={hasCaption ? '' : label}
          loading={index === 0 ? 'eager' : 'lazy'}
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
 * One banner at a time: swipe or use the dots. It also advances on its own every few seconds, pausing while touched or
 * pointed at, while the page is in the background, and for people who prefer reduced motion.
 */
function Carousel({
  banners,
  className,
  frameClassName,
  children,
}: {
  banners: Banner[];
  className?: string;
  /** On the clipped box around the slides, e.g. rounded corners. */
  frameClassName?: string;
  children: (banner: Banner, index: number) => ReactNode;
}) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const pausedUntil = useRef(0);
  const count = banners.length;

  // Which slide is first in view, from the scroll position (swipes and auto-advance alike).
  const onScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const index = Math.min(count - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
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

  return (
    <section aria-roledescription="carousel" aria-label="Offers and updates" className={className}>
      <div className={cn('relative overflow-hidden', frameClassName)}>
        <ul
          ref={trackRef}
          onScroll={onScroll}
          onPointerDown={pause}
          onPointerMove={pause}
          onTouchStart={pause}
          onFocus={pause}
          className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {banners.map((banner, index) => (
            <li
              key={banner.id}
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${count}`}
              className="w-full shrink-0 snap-start snap-always"
            >
              {children(banner, index)}
            </li>
          ))}
        </ul>
      </div>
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

/**
 * The app home screen's banners (phones and tablets; managed in Admin › Home banners), one at a
 * time, as wide as whatever it is placed in. Shows nothing when there are no active banners.
 */
export function BannerCarousel({ className }: { className?: string }) {
  const { data: banners = [], isPending } = usePublicBanners();
  // Tailwind's `sm`, where FRAME changes shape.
  const isPhone = !useMediaQuery('(min-width: 40rem)');
  const shape = isPhone ? BANNER_PHONE : BANNER_WIDE;

  if (isPending) {
    return (
      <div className={className} aria-hidden="true">
        <div className={cn('animate-pulse bg-slate-200/80', FRAME)} />
      </div>
    );
  }
  if (banners.length === 0) return null;
  return (
    <Carousel banners={banners} className={className}>
      {(banner, index) => (
        <Slide
          banner={banner}
          index={index}
          total={banners.length}
          frame={FRAME}
          ratio={shape.width / shape.height}
          mobile={isPhone}
        />
      )}
    </Carousel>
  );
}

/**
 * The same banners on the desktop home page: a rounded carousel under the hero, with those whose
 * "On desktop" switch is on. Takes no space at all when there are none (or while they load).
 */
export function BannerStrip() {
  const { data } = usePublicBanners();
  const banners = (data ?? []).filter((b) => b.showOnDesktop);
  if (banners.length === 0) return null;
  return (
    <div className="bg-white pt-8 pb-6">
      <Container>
        <Carousel banners={banners} frameClassName="rounded-3xl">
          {(banner, index) => (
            <Slide
              banner={banner}
              index={index}
              total={banners.length}
              frame={DESKTOP_FRAME.className}
              ratio={DESKTOP_FRAME.ratio}
              maxCut={DESKTOP_FRAME.maxCut}
            />
          )}
        </Carousel>
      </Container>
    </div>
  );
}
