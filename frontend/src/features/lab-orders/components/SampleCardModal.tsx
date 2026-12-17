import {
  BadgeCheck,
  Building2,
  CircleCheck,
  Clock3,
  Droplets,
  FileCheck2,
  Hash,
  Hourglass,
  Loader,
  Phone,
  TestTube,
  TriangleAlert,
  UserRound,
  Wallet,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { QueryState } from '@/components/feedback';
import { Button, Modal } from '@/components/ui';
import { cn } from '@/lib/cn';
import { clockTime, formatDate, telLink } from '@/lib/format';
import type { SampleCard } from '@/types/api';

import { useSampleCard } from '../api';
import { CollectionWindowTag } from './CollectionWindow';

type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';
const TONE: Record<Tone, string> = {
  neutral: 'bg-slate-50 text-slate-600 ring-slate-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
};

const TEST_STATUS: Record<
  SampleCard['tests'][number]['status'],
  { label: string; tone: Tone; icon: LucideIcon }
> = {
  to_collect: { label: 'To collect', tone: 'warning', icon: Hourglass },
  collected: { label: 'Collected', tone: 'success', icon: CircleCheck },
  processing: { label: 'Processing', tone: 'info', icon: Loader },
  report_ready: { label: 'Report ready', tone: 'success', icon: FileCheck2 },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: XCircle },
};

const GENDER: Record<NonNullable<SampleCard['person']['gender']>, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
};

const RELATION: Record<string, string> = {
  spouse: 'Spouse',
  child: 'Child',
  parent: 'Parent',
  sibling: 'Sibling',
  grandparent: 'Grandparent',
  other: 'Family member',
};

function Pill({ tone, icon: Icon, children }: { tone: Tone; icon: LucideIcon; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
        TONE[tone],
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2.5">
      <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** Where the person is today: what the counter needs to know before taking the sample. */
function checkInPill(c: SampleCard) {
  if (c.state === 'waiting')
    return (
      <Pill tone="success" icon={BadgeCheck}>
        Checked in{c.checkedInAt ? ` at ${clockTime(c.checkedInAt)}` : ''}
      </Pill>
    );
  if (c.state === 'expected')
    return (
      <Pill tone="warning" icon={Clock3}>
        Not checked in at the reception yet
      </Pill>
    );
  if (c.state === 'collected')
    return (
      <Pill tone="info" icon={TestTube}>
        Sample collected{c.sampleCollectedAt ? ` at ${clockTime(c.sampleCollectedAt)}` : ''}
      </Pill>
    );
  return (
    <Pill tone="success" icon={FileCheck2}>
      Report ready
    </Pill>
  );
}

/**
 * The sample collection card: only what the counter needs about one person (identity, tests,
 * fasting and preparation, branch and payment). No doctor's notes, prices or other billing.
 */
export function SampleCardModal({
  orderId,
  onClose,
  onCollect,
  busy,
}: {
  orderId: string | null;
  onClose: () => void;
  /** Shown while the sample is still to be taken, for those allowed to mark it. */
  onCollect?: () => void;
  busy?: boolean;
}) {
  const card = useSampleCard(orderId ?? undefined);
  const ticket = card.data?.ticketNo;
  return (
    <Modal
      open={orderId !== null}
      onClose={onClose}
      size="lg"
      title={ticket ? `Sample collection · Token ${ticket}` : 'Sample collection'}
    >
      <QueryState query={card}>
        {(c) => <CardBody card={c} onClose={onClose} onCollect={onCollect} busy={busy} />}
      </QueryState>
    </Modal>
  );
}

function CardBody({
  card: c,
  onClose,
  onCollect,
  busy,
}: {
  card: SampleCard;
  onClose: () => void;
  onCollect?: () => void;
  busy?: boolean;
}) {
  const open = c.state === 'waiting' || c.state === 'expected';
  const active = c.tests.filter((t) => t.status !== 'cancelled');
  const fastingTests = active.filter((t) => t.fastingHours);
  const preparations = active.filter((t) => t.preparation);
  const details = [
    c.person.age !== undefined ? `${c.person.age} ${c.person.age === 1 ? 'yr' : 'yrs'}` : 'Age not given',
    c.person.gender ? GENDER[c.person.gender] : 'Gender not given',
  ];
  const confirmed = c.orderStatus !== 'cancelled' && c.orderStatus !== 'pending_payment';

  return (
    <div className="space-y-6">
      {/* 1. Who they are */}
      <Section title="Patient">
        <div className="flex items-start gap-3.5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <UserRound className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-lg leading-tight font-semibold break-words text-slate-900">{c.person.name}</p>
            <p className="text-sm text-slate-600">
              {details.join(' · ')}
              {c.person.relation && (
                <span className="text-slate-500">
                  {' '}
                  · {RELATION[c.person.relation] ?? 'Family member'} of the account holder
                </span>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              {c.bookingNo && (
                <span className="inline-flex items-center gap-1">
                  <Hash className="size-3.5" aria-hidden="true" />
                  Booking <span className="font-mono text-slate-700">{c.bookingNo}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Hash className="size-3.5" aria-hidden="true" />
                Order <span className="font-mono text-slate-700">{c.orderNo}</span>
              </span>
              {c.person.phone && (
                <a
                  href={telLink(c.person.phone)}
                  className="inline-flex items-center gap-1 text-brand-700 hover:underline"
                >
                  <Phone className="size-3.5" aria-hidden="true" />
                  {c.person.phone}
                </a>
              )}
            </div>
            <div className="pt-0.5">{checkInPill(c)}</div>
          </div>
        </div>
      </Section>

      {/* 2. What to take */}
      <Section title={`Tests (${active.length})`}>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
          {c.tests.map((t) => {
            const s = TEST_STATUS[t.status];
            return (
              <li key={t.code} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TestTube
                    className={cn(
                      'size-4 shrink-0',
                      t.status === 'cancelled' ? 'text-slate-300' : 'text-violet-500',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'text-sm font-medium break-words',
                        t.status === 'cancelled' ? 'text-slate-400 line-through' : 'text-slate-900',
                      )}
                    >
                      {t.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t.code}
                      {t.sampleType && (
                        <>
                          {' · '}
                          <Droplets className="inline size-3 align-[-2px]" aria-hidden="true" />{' '}
                          {t.sampleType}
                        </>
                      )}
                    </p>
                    {t.includes && (
                      <p className="text-xs text-slate-500">
                        Includes: {t.includes.map((i) => i.name).join(', ')}
                      </p>
                    )}
                  </div>
                </div>
                <Pill tone={s.tone} icon={s.icon}>
                  {s.label}
                </Pill>
              </li>
            );
          })}
        </ul>
      </Section>

      {/* 3. Fasting and preparation: to check before taking the sample */}
      <Section title="Fasting & preparation">
        <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          Booked for <CollectionWindowTag value={c.collectionWindow} />
        </p>
        {c.fastingHours > 0 ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">Fasting required: {c.fastingHours} hours</p>
              <p className="text-amber-800">
                Ask when they last ate before taking the sample
                {fastingTests.length < active.length &&
                  ` (for ${fastingTests.map((t) => t.name).join(', ')})`}
                .
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm font-medium text-emerald-800">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            No fasting needed
          </div>
        )}
        {preparations.length > 0 && (
          <ul className="space-y-1.5 text-sm">
            {preparations.map((t) => (
              <li key={t.code} className="rounded-lg bg-slate-50 px-3.5 py-2.5">
                <span className="font-medium text-slate-900">{t.name}: </span>
                <span className="text-slate-700">{t.preparation}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {/* 4. Where, and is it confirmed and paid */}
      <Section title="Branch & order">
        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Fact icon={Building2} label="Branch">
            {c.branch.name}
          </Fact>
          <Fact icon={BadgeCheck} label="Order">
            {confirmed ? (
              <span className="text-emerald-700">Confirmed</span>
            ) : (
              <span className="text-red-700">
                {c.orderStatus === 'cancelled' ? 'Cancelled' : 'Not confirmed'}
              </span>
            )}
            <span className="block text-xs font-normal text-slate-500">
              For {formatDate(c.date, { weekday: 'short', day: 'numeric', month: 'short' })}
            </span>
          </Fact>
          <Fact icon={Wallet} label="Payment">
            {c.free ? (
              <span className="text-emerald-700">Nothing to pay</span>
            ) : c.paymentStatus === 'paid' ? (
              <span className="text-emerald-700">Paid</span>
            ) : c.paymentStatus === 'refunded' ? (
              <span className="text-slate-700">Refunded</span>
            ) : (
              <>
                <span className="text-red-700">Not paid</span>
                <span className="block text-xs font-normal text-slate-500">To be paid at the reception</span>
              </>
            )}
          </Fact>
        </dl>
        {c.notes && <p className="text-xs break-words text-slate-500">Booking note: {c.notes}</p>}
      </Section>

      <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
        {open && onCollect && (
          <Button
            disabled={busy}
            onClick={onCollect}
            aria-label={`Mark sample collected from ${c.person.name}`}
          >
            <TestTube className="size-4" aria-hidden="true" />
            Sample collected
          </Button>
        )}
      </div>
    </div>
  );
}

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 px-3.5 py-3">
      <dt className="flex items-center gap-1.5 text-xs text-slate-500">
        <Icon className="size-3.5" aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-slate-900">{children}</dd>
    </div>
  );
}
