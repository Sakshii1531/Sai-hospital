import { CalendarCheck, Map as MapIcon, MapPin, Phone, Siren } from 'lucide-react';
import { Link } from 'react-router';

import { QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { useBranches } from '@/features/branches';
import { useContacts } from '@/features/settings';

const mapLink = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** Public: emergency number and every branch's address and phone. */
export function ContactPage() {
  const { emergencyPhone } = useContacts();
  const branches = useBranches({ page: 1, limit: 20 });

  return (
    <div className="space-y-8">
      <div>
        <p className="hidden text-sm font-semibold text-brand-600 lg:block">Contact</p>
        <h1 className="sr-only mt-1 text-2xl lg:not-sr-only font-semibold tracking-tight text-slate-900 sm:text-3xl">
          We are here to help
        </h1>
        <p className="text-sm text-slate-600 lg:mt-1.5 lg:text-base">
          Call a branch, find us on the map, or book your visit online.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <a
          href={`tel:${emergencyPhone}`}
          className="flex items-center gap-4 rounded-2xl bg-red-600 p-6 text-white hover:bg-red-700"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Siren className="size-6" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-sm text-red-100">Emergency, 24 hours a day</span>
            <span className="block text-xl font-semibold">{emergencyPhone}</span>
          </span>
        </a>
        <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-6">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <CalendarCheck className="size-6" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">Book online</span>
            <span className="block text-sm text-slate-500">
              Choose a doctor and a time in about a minute.
            </span>
          </span>
          <Link to="/app/book" className={buttonStyles()}>
            Book
          </Link>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">Our branches</h2>
        <QueryState query={branches} isEmpty={(d) => d.items.length === 0}>
          {({ items }) => (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((b) => {
                const address = `${b.address}, ${b.city}`;
                return (
                  <article
                    key={b.id}
                    className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5"
                  >
                    <h3 className="font-semibold text-slate-900">{b.name}</h3>
                    <p className="mt-3 flex gap-2.5 text-sm text-slate-600">
                      <MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
                      {address}
                    </p>
                    <a
                      href={`tel:${b.phone}`}
                      className="mt-2 flex items-center gap-2.5 text-sm text-slate-600 hover:text-brand-700"
                    >
                      <Phone className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                      {b.phone}
                    </a>
                    <div className="mt-5 flex gap-2 border-t border-slate-100 pt-4">
                      <a
                        href={`tel:${b.phone}`}
                        className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                      >
                        <Phone className="size-4" aria-hidden="true" />
                        Call
                      </a>
                      <a
                        href={mapLink(address)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                      >
                        <MapIcon className="size-4" aria-hidden="true" />
                        Directions
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </QueryState>
      </section>
    </div>
  );
}
