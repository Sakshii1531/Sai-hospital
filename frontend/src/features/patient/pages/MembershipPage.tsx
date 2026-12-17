import { ArrowRight, CalendarClock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Badge, buttonStyles, Card, PageHeader } from '@/components/ui';
import { useContacts } from '@/features/settings';
import {
  describeBenefits,
  joinPlanPath,
  MembershipCard,
  PATIENT_MEMBERSHIP_PAGE,
  PatientPlanList,
  RENEWAL_REMINDER_DAYS,
  useMyMemberships,
} from '@/features/memberships';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Membership } from '@/types/api';

const DAY_MS = 86_400_000;

/** The card, then what is left of each benefit. */
function CurrentMembership({ membership: m }: { membership: Membership }) {
  const { emergencyPhone } = useContacts();
  // Counted benefits show what is left; the rest as the plan describes them.
  const lines = describeBenefits(m.benefits).map((b) =>
    b.key === 'free_consultations'
      ? { ...b, text: `${m.freeConsultationsLeft} of ${m.freeConsultations} free consultations left` }
      : b.key === 'free_health_checkups'
        ? { ...b, text: `${m.freeCheckupsLeft} of ${m.freeCheckups} free health check-ups left` }
        : b,
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
      <MembershipCard membership={m} />
      <Card className="p-5">
        <p className="text-sm font-semibold text-slate-900">Your benefits</p>
        <p className="mt-0.5 text-xs text-slate-500">
          Applied automatically to your own bookings. Show your member ID or QR code at the reception for the
          rest.
        </p>
        <ul className="mt-3 grid gap-2 text-sm">
          {lines.map((b) => (
            <li key={b.key} className="flex gap-2.5">
              <b.icon className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
              <span className="text-slate-700">{b.text}</span>
            </li>
          ))}
        </ul>
        {m.benefits.some((b) => b.key === 'emergency_support') && (
          <p className="mt-3 text-sm text-slate-700">
            Emergency line (24×7):{' '}
            <a href={`tel:${emergencyPhone}`} className="font-semibold text-brand-700">
              {emergencyPhone}
            </a>
          </p>
        )}
        {m.benefits.some((b) => b.key === 'hospitalisation_discount' || b.key === 'pharmacy_discount') && (
          <p className="mt-2 text-xs text-slate-500">
            Show this card at the billing or pharmacy counter for your hospitalisation and pharmacy discounts.
          </p>
        )}
        <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
          Benefits are for you, the account holder. Family members you book for pay the usual price.
        </p>
      </Card>
    </div>
  );
}

/** A renewal bought early: it waits for the current membership to end. */
function UpcomingRenewal({ membership: m }: { membership: Membership }) {
  return (
    <Card className="flex items-start gap-3 border-brand-200 bg-brand-50 p-4">
      <CalendarClock className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden="true" />
      <div className="text-sm">
        <p className="font-semibold text-slate-900">Renewal confirmed: {m.plan.name}</p>
        <p className="text-slate-600">
          Starts on {m.startsAt && formatDate(m.startsAt)}, when your current membership ends, and runs until{' '}
          {m.endsAt && formatDate(m.endsAt)}. Same member ID.
        </p>
      </div>
    </Card>
  );
}

function PastMemberships({ items }: { items: Membership[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-slate-900">Earlier memberships</h2>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
        {items.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div>
              <p className="font-medium text-slate-900">{m.plan.name}</p>
              <p className="text-xs text-slate-500">
                {m.startsAt && m.endsAt
                  ? `${formatDate(m.startsAt)} – ${formatDate(m.endsAt)}`
                  : formatDate(m.createdAt)}
                {m.status === 'cancelled' && m.cancelReason && ` · ${m.cancelReason}`}
              </p>
            </div>
            {m.status === 'cancelled' ? (
              <Badge tone="danger">
                Cancelled{m.refundAmount ? ` · ${formatCurrency(m.refundAmount)} refunded` : ''}
              </Badge>
            ) : (
              <Badge tone="warning">Expired</Badge>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MembershipPage() {
  const mine = useMyMemberships();
  return (
    <div className="space-y-6">
      <PageHeader {...PATIENT_MEMBERSHIP_PAGE} />
      <QueryState query={mine}>{(list) => <MyMembership list={list} />}</QueryState>
    </div>
  );
}

function MyMembership({ list }: { list: Membership[] }) {
  const [now] = useState(() => Date.now());
  const active = list.find((m) => m.status === 'active');
  const upcoming = list.find((m) => m.status === 'upcoming');
  const past = list.filter((m) => m.status === 'expired' || m.status === 'cancelled').slice(0, 5);
  const endsSoon =
    active?.endsAt && !upcoming && Date.parse(active.endsAt) - now <= RENEWAL_REMINDER_DAYS * DAY_MS;

  return (
    <>
      {active && <CurrentMembership membership={active} />}
      {upcoming &&
        (active ? <UpcomingRenewal membership={upcoming} /> : <MembershipCard membership={upcoming} />)}
      {endsSoon && (
        <Alert tone="info" title={`Your membership ends on ${formatDate(active.endsAt!)}`}>
          Renew now to keep your benefits. The new period starts when this one ends, so you lose no days.
        </Alert>
      )}

      {/* Choosing a plan opens its checkout: a summary of what, when and for whom, then the payment. */}
      {!upcoming && (
        <section className="space-y-3">
          {active ? (
            <div>
              <h2 className="text-base font-semibold text-slate-900">Renew early</h2>
              <p className="text-sm text-slate-600">
                Choose any plan. It starts on {active.endsAt && formatDate(active.endsAt)}, when your current
                one ends, so the days you have left are kept.
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              You are not a member yet. Choose a plan to see what it includes before you pay.
            </p>
          )}
          <PatientPlanList
            footer={(plan) => (
              <Link
                to={joinPlanPath(plan.id)}
                className={cn(buttonStyles({ variant: active ? 'secondary' : 'primary' }), 'w-full')}
              >
                {active ? `Renew with ${plan.name}` : `Join ${plan.name}`}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
          />
        </section>
      )}

      <PastMemberships items={past} />
    </>
  );
}
