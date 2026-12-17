import { ArrowRight, CalendarDays, Tag } from 'lucide-react';

import { Container } from '@/layouts/SiteLayout';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Announcement } from '@/types/api';

import { useLiveAnnouncements } from '../api';
import { CtaLink } from './CtaLink';

/** The home page shows a tidy handful; the rest wait their turn (order in the admin). */
const MAX_OFFERS = 6;

const dateLine = (o: Announcement) => {
  const day = (d: string) => formatDate(d, { day: 'numeric', month: 'short' });
  if (o.startDate && o.endDate)
    return o.startDate === o.endDate ? `On ${day(o.startDate)}` : `${day(o.startDate)} – ${day(o.endDate)}`;
  if (o.endDate) return `Till ${day(o.endDate)}`;
  if (o.startDate) return `From ${day(o.startDate)}`;
  return undefined;
};

function OfferCard({ offer, className }: { offer: Announcement; className?: string }) {
  const image = mediaUrl(offer.imageUrl);
  const when = dateLine(offer);
  return (
    <article
      className={cn(
        'flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70',
        className,
      )}
    >
      <div className="relative aspect-[2/1] shrink-0 overflow-hidden bg-gradient-to-br from-brand-50 to-brand-100">
        {image ? (
          <img src={image} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-brand-600">
            <Tag className="size-10" aria-hidden="true" />
          </div>
        )}
        {offer.badge && (
          <span className="absolute top-3 left-3 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold tracking-wide text-amber-950 uppercase shadow-sm">
            {offer.badge}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h3 className="line-clamp-2 font-semibold text-slate-900 sm:text-lg">{offer.title}</h3>
        {offer.description && (
          <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-slate-600">{offer.description}</p>
        )}
        {when && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            {when}
          </p>
        )}
        {offer.ctaLink && (
          <CtaLink
            to={offer.ctaLink}
            className="mt-auto inline-flex items-center gap-1 self-start pt-4 text-sm font-semibold text-brand-700 hover:text-brand-800"
          >
            {offer.ctaLabel || 'View offer'}
            <ArrowRight className="size-4" aria-hidden="true" />
          </CtaLink>
        )}
      </div>
    </article>
  );
}

/**
 * Active offers and health camps (Admin › Announcements & offers). Desktop: a grid of up to six
 * cards; phones: a swipeable row. Renders nothing when none are live.
 */
export function OffersSection({
  branchId,
  variant = 'grid',
  className,
}: {
  branchId?: string;
  variant?: 'grid' | 'slider';
  className?: string;
}) {
  const { data: offers = [] } = useLiveAnnouncements('offer', branchId, MAX_OFFERS);
  if (offers.length === 0) return null;

  if (variant === 'slider')
    return (
      <section aria-labelledby="offers-heading" className={className}>
        <h2 id="offers-heading" className="mb-3 px-4 text-lg font-semibold text-slate-900">
          Offers & camps
        </h2>
        <ul className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none]">
          {offers.map((o) => (
            <li key={o.id} className="flex w-[78%] max-w-[18rem] shrink-0 snap-start">
              <OfferCard offer={o} className="w-full" />
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <section aria-labelledby="offers-heading" className={cn('py-8 sm:py-20', className)}>
      <Container className="space-y-5 sm:space-y-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="offers-heading" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Offers & health camps
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 sm:mt-2 sm:text-lg">
            Running now at our hospital: check-up offers, camps and limited-time savings.
          </p>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {offers.map((o) => (
            <li key={o.id}>
              <OfferCard offer={o} />
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
