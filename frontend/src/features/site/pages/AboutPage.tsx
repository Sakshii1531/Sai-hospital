import {
  ArrowRight,
  Award,
  Building2,
  CalendarCheck,
  CircleCheck,
  Eye,
  HeartHandshake,
  Layers,
  Phone,
  Stethoscope,
  Target,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { useAboutPage } from '@/features/about';
import { useDepartments } from '@/features/departments';
import { useSiteName } from '@/features/settings';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import type { AboutPage as AboutContent } from '@/types/api';

import { PageBanner } from '../components/PageBanner';

/** Blank lines separate paragraphs; single line breaks are kept inside a paragraph. */
const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/**
 * Public: the hospital's About us page. Everything comes from Admin › About us page; a part
 * with nothing written is left out.
 */
export function AboutPage() {
  const query = useAboutPage();
  return <QueryState query={query}>{(page) => <AboutContentView page={page} />}</QueryState>;
}

function AboutContentView({ page }: { page: AboutContent }) {
  const siteName = useSiteName();
  const hasVisionOrMission = Boolean(page.vision || page.mission);

  return (
    <div className="space-y-10 sm:space-y-16">
      <PageBanner
        icon={Building2}
        title={page.heading ?? `About ${siteName}`}
        text={page.intro ?? 'Who we are, what we stand for and the care we provide to every patient.'}
      />

      {page.stats.length > 0 && (
        <section
          aria-label="Highlights"
          className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6"
        >
          {page.stats.map((s) => (
            <div
              key={`${s.value}-${s.label}`}
              className="rounded-xl border border-slate-200 bg-white p-4 text-center"
            >
              <p className="text-2xl font-semibold tracking-tight text-brand-700 sm:text-3xl">{s.value}</p>
              <p className="mt-1 text-sm text-slate-600">{s.label}</p>
            </div>
          ))}
        </section>
      )}

      {page.story && (
        <section
          className={cn(
            'grid items-center gap-6 sm:gap-10',
            page.storyImageUrl && 'lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]',
          )}
        >
          <div>
            <SectionHeading title="Our story" />
            <div className="mt-4 space-y-4 text-base leading-relaxed whitespace-pre-line text-slate-700">
              {paragraphs(page.story).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </div>
          {page.storyImageUrl && (
            <img
              src={mediaUrl(page.storyImageUrl)}
              alt={`${siteName}`}
              className="aspect-[4/3] w-full rounded-2xl object-cover shadow-sm"
            />
          )}
        </section>
      )}

      {hasVisionOrMission && (
        <section className={cn('grid gap-4 sm:gap-6', page.vision && page.mission && 'md:grid-cols-2')}>
          {page.vision && <StatementCard icon={Eye} title="Our vision" text={page.vision} />}
          {page.mission && <StatementCard icon={Target} title="Our mission" text={page.mission} />}
        </section>
      )}

      {page.values.length > 0 && (
        <section>
          <SectionHeading title="Our values" text="The principles that guide our care, every day." />
          <CardGrid items={page.values} icon={HeartHandshake} />
        </section>
      )}

      {page.facilities.length > 0 && (
        <section>
          <SectionHeading title="Infrastructure & facilities" text={`What you will find at ${siteName}.`} />
          <CardGrid items={page.facilities} icon={CircleCheck} />
        </section>
      )}

      {page.gallery.length > 0 && (
        <section>
          <SectionHeading title="Inside our hospital" />
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {page.gallery.map((photo) => (
              <figure key={photo.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <img
                  src={mediaUrl(photo.url)}
                  alt={photo.caption ?? `Photo of ${siteName}`}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover"
                />
                {photo.caption && (
                  <figcaption className="px-4 py-3 text-sm text-slate-700">{photo.caption}</figcaption>
                )}
              </figure>
            ))}
          </div>
        </section>
      )}

      {page.showDepartments && <Departments />}

      {page.achievements.length > 0 && (
        <section>
          <SectionHeading title="Achievements" text="Milestones and recognition along the way." />
          <ol className="mt-6 space-y-0 border-l-2 border-brand-100 pl-6 sm:ml-2">
            {page.achievements.map((a, i) => (
              <li key={i} className="relative pb-6 last:pb-0">
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 -left-[2.1rem] flex size-6 items-center justify-center rounded-full bg-brand-600 text-white ring-4 ring-white"
                >
                  <Award className="size-3.5" />
                </span>
                {a.year && <p className="text-sm font-semibold text-brand-700">{a.year}</p>}
                <p className="font-semibold text-slate-900">{a.title}</p>
                {a.text && <p className="mt-1 text-sm text-slate-600">{a.text}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {page.commitment && (
        <section className="rounded-2xl border border-brand-100 bg-brand-50 px-5 py-7 sm:rounded-3xl sm:px-10 sm:py-10">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-lg bg-white text-brand-600">
              <HeartHandshake className="size-5" aria-hidden="true" />
            </span>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              Our commitment to patient care
            </h2>
          </div>
          <div className="mt-4 max-w-3xl space-y-3 text-base leading-relaxed whitespace-pre-line text-slate-700">
            {paragraphs(page.commitment).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col items-start gap-4 rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 px-5 py-7 text-white sm:flex-row sm:items-center sm:justify-between sm:rounded-3xl sm:px-10">
        <div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-3xl">Ready to see a doctor?</h2>
          <p className="mt-1 text-brand-100">Book a visit online, or talk to our team.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/book-appointment"
            className={cn(buttonStyles({ variant: 'secondary' }), 'rounded-full border-0 px-5')}
          >
            <CalendarCheck className="size-4" aria-hidden="true" />
            Book appointment
          </Link>
          <Link
            to="/contact"
            className="inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-sm font-medium text-white ring-1 ring-white/40 hover:bg-white/10 lg:h-9"
          >
            <Phone className="size-4" aria-hidden="true" />
            Contact us
          </Link>
        </div>
      </section>
    </div>
  );
}

function SectionHeading({ title, text }: { title: string; text?: string }) {
  return (
    <div>
      <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
      {text && <p className="mt-1.5 text-sm text-slate-600 sm:mt-2 sm:text-base">{text}</p>}
    </div>
  );
}

function StatementCard({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
      <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-lg font-semibold text-slate-900 sm:text-2xl">{title}</h2>
      <p className="mt-2 leading-relaxed whitespace-pre-line text-slate-700">{text}</p>
    </div>
  );
}

function CardGrid({ items, icon: Icon }: { items: { title: string; text?: string }[]; icon: LucideIcon }) {
  return (
    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((item, i) => (
        <div key={i} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <Icon className="size-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-slate-900">{item.title}</p>
            {item.text && <p className="mt-1 text-sm text-slate-600">{item.text}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The active departments, each linking to its doctors. */
function Departments() {
  const query = useDepartments({ page: 1, limit: 100, isActive: 'true' });
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section>
      <SectionHeading title="Our specialities" text="Specialist care across disciplines, under one roof." />
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((d) => (
          <DepartmentLink key={d.id} to={`/doctors?departmentId=${d.id}`} name={d.name}>
            {d.description}
          </DepartmentLink>
        ))}
      </div>
      <Link
        to="/doctors"
        className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
      >
        <Stethoscope className="size-4" aria-hidden="true" />
        Find a doctor
      </Link>
    </section>
  );
}

function DepartmentLink({ to, name, children }: { to: string; name: string; children?: ReactNode }) {
  return (
    <Link
      to={to}
      className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/40"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
        <Layers className="size-4.5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-slate-900">{name}</span>
        {children && <span className="mt-0.5 line-clamp-2 block text-sm text-slate-600">{children}</span>}
      </span>
      <ArrowRight
        className="mt-1 size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600"
        aria-hidden="true"
      />
    </Link>
  );
}
