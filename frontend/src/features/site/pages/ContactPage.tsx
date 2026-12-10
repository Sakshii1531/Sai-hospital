import {
  ArrowRight,
  Building2,
  CalendarCheck,
  Clock,
  Headphones,
  Mail,
  Map as MapIcon,
  MessageSquareText,
  MapPin,
  Navigation,
  Phone,
  Siren,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { useBranches } from '@/features/branches';
import { useContacts, useSiteName } from '@/features/settings';
import { ContactForm } from '@/features/support';
import { cn } from '@/lib/cn';
import type { Branch } from '@/types/api';

import { BannerChip, PageBanner } from '../components/PageBanner';

const mapLink = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
const mapEmbed = (address: string) =>
  `https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=15&output=embed`;

/**
 * Public: how to reach the hospital. A heading banner, quick contact cards (emergency, helpline,
 * email, booking), a "Send us a message" form and every branch with a map preview, call and
 * directions.
 */
export function ContactPage() {
  const siteName = useSiteName();
  const { emergencyPhone, supportPhone, supportEmail, supportHours } = useContacts();
  const branches = useBranches({ page: 1, limit: 20 });

  return (
    <div className="space-y-8 sm:space-y-12">
      <PageBanner
        icon={Headphones}
        title="We are here to help"
        text="Call us, visit a branch near you, or book your visit online. Our team will guide you."
      >
        {supportHours && <BannerChip icon={Clock}>Helpline: {supportHours}</BannerChip>}
      </PageBanner>

      {/* Quick contact */}
      <section
        aria-label="Ways to reach us"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4"
      >
        <ContactCard
          tone="danger"
          icon={Siren}
          label="Emergency · 24×7"
          value={emergencyPhone}
          href={`tel:${emergencyPhone}`}
          action="Call now"
        />
        <ContactCard
          icon={Phone}
          label="Helpline"
          value={supportPhone}
          href={`tel:${supportPhone}`}
          action="Call"
        />
        {supportEmail ? (
          <ContactCard
            icon={Mail}
            label="Email us"
            value={supportEmail}
            href={`mailto:${supportEmail}`}
            action="Write to us"
          />
        ) : (
          <ContactCard
            icon={Stethoscope}
            label="Find a doctor"
            value="All specialities"
            to="/doctors"
            action="Browse"
          />
        )}
        <ContactCard
          icon={CalendarCheck}
          label="Book online"
          value="In about a minute"
          to="/book-appointment"
          action="Book"
        />
      </section>

      {/* Contact form */}
      <section
        aria-labelledby="contact-form-heading"
        className="grid grid-cols-1 gap-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:grid-cols-[2fr_3fr] lg:gap-10"
      >
        <div>
          <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <MessageSquareText className="size-5" aria-hidden="true" />
          </span>
          <h2
            id="contact-form-heading"
            className="mt-4 text-xl font-semibold tracking-tight text-slate-900 sm:text-3xl"
          >
            Send us a message
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Questions about a doctor, a test, a bill or anything else? Write to us and our team will get
            back to you.
          </p>
          {supportHours && (
            <p className="mt-4 inline-flex items-center gap-2 text-sm text-slate-500">
              <Clock className="size-4" aria-hidden="true" />
              We reply during {supportHours}
            </p>
          )}
        </div>
        <ContactForm />
      </section>

      {/* Branches */}
      <section className="space-y-4 sm:space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">Our branches</h2>
            <p className="mt-1.5 text-sm text-slate-600 sm:mt-2 sm:text-base">
              Visit the {siteName} branch closest to you.
            </p>
          </div>
        </div>
        <QueryState query={branches} isEmpty={(d) => d.items.length === 0}>
          {({ items }) => (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {items.map((b) => (
                <BranchCard key={b.id} branch={b} />
              ))}
            </div>
          )}
        </QueryState>
      </section>
    </div>
  );
}

/** One way to reach us: icon, label, the number/address and an action. Links as a whole. */
function ContactCard({
  icon: Icon,
  label,
  value,
  action,
  href,
  to,
  tone = 'default',
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  action: string;
  href?: string;
  to?: string;
  tone?: 'default' | 'danger';
}) {
  const danger = tone === 'danger';
  const body: ReactNode = (
    <>
      <span
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors',
          danger
            ? 'bg-white/15 text-white'
            : 'bg-brand-50 text-brand-700 group-hover:bg-brand-600 group-hover:text-white',
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-xs font-medium', danger ? 'text-red-100' : 'text-slate-500')}>
          {label}
        </span>
        <span
          className={cn(
            'mt-0.5 block truncate font-semibold',
            danger ? 'text-lg text-white' : 'text-[15px] text-slate-900',
          )}
        >
          {value}
        </span>
      </span>
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-1 text-sm font-semibold',
          danger ? 'text-white' : 'text-brand-700',
        )}
      >
        {action}
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </span>
    </>
  );
  const className = cn(
    'group flex items-center gap-3.5 rounded-2xl p-4 transition-all sm:p-5',
    danger
      ? 'bg-gradient-to-br from-red-600 to-red-700 shadow-lg shadow-red-600/20 hover:from-red-700 hover:to-red-800'
      : 'border border-slate-200 bg-white shadow-sm hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md',
  );
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <a href={href} className={className}>
      {body}
    </a>
  );
}

/** A branch: map preview, name and city, address and phone, then Call and Directions. */
function BranchCard({ branch: b }: { branch: Branch }) {
  const address = `${b.address}, ${b.city}`;
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md">
      <div className="relative h-40 bg-brand-50">
        <iframe
          title={`Map: ${b.name}`}
          src={mapEmbed(address)}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          className="absolute inset-0 h-full w-full border-0 grayscale-[30%]"
        />
        <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm">
          <MapPin className="size-3.5 text-brand-600" aria-hidden="true" />
          <span className="capitalize">{b.city}</span>
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <Building2 className="size-5" aria-hidden="true" />
          </span>
          <h3 className="min-w-0 truncate text-base font-semibold text-slate-900 capitalize sm:text-lg">
            {b.name}
          </h3>
        </div>

        <dl className="mt-4 space-y-2.5 text-sm">
          <div className="flex gap-2.5">
            <dt className="sr-only">Address</dt>
            <MapIcon className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd className="text-slate-600 first-letter:uppercase">{address}</dd>
          </div>
          <div className="flex gap-2.5">
            <dt className="sr-only">Phone</dt>
            <Phone className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dd>
              <a href={`tel:${b.phone}`} className="text-slate-600 tabular-nums hover:text-brand-700">
                {b.phone}
              </a>
            </dd>
          </div>
        </dl>

        <div className="mt-auto grid grid-cols-2 gap-2 pt-5">
          <a
            href={`tel:${b.phone}`}
            className={cn(buttonStyles({ variant: 'secondary' }), 'w-full rounded-lg')}
          >
            <Phone className="size-4" aria-hidden="true" />
            Call
          </a>
          <a
            href={mapLink(address)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonStyles(), 'w-full rounded-lg')}
          >
            <Navigation className="size-4" aria-hidden="true" />
            Directions
          </a>
        </div>
      </div>
    </article>
  );
}
