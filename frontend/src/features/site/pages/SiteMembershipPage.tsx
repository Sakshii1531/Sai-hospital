import {
  ArrowRight,
  BadgePercent,
  Building2,
  Check,
  CreditCard,
  Crown,
  ListChecks,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';

import { EmptyState, QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { useAuth } from '@/features/auth';
import {
  describeBenefits,
  formatValidity,
  joinPlanPath,
  useMyMemberships,
  usePlans,
} from '@/features/memberships';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import type { MembershipPlan } from '@/types/api';

import { AppPromo } from '../components/AppPromo';
import { BannerChip, PageBanner } from '../components/PageBanner';

const HIGHLIGHTS: Array<{ icon: LucideIcon; text: string }> = [
  { icon: Building2, text: 'Valid at all our branches' },
  { icon: BadgePercent, text: 'Consultations, tests and more' },
  { icon: CreditCard, text: 'Join online in minutes' },
];

const STEPS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: ListChecks,
    title: 'Choose a plan',
    text: 'Compare the benefits and pick the plan that suits you.',
  },
  { icon: CreditCard, title: 'Pay online', text: 'Sign in to your account and pay for the plan online.' },
  {
    icon: Wallet,
    title: 'Save on every visit',
    text: 'Your benefits apply on consultations, tests and bills.',
  },
];

/** Public: membership plans and their benefits. Joining happens in the patient's account. */
export function SiteMembershipPage() {
  const plans = usePlans({ page: 1, limit: 20, isActive: 'true' });
  // A signed-in member sees their plan marked, and "Renew" instead of "Join".
  const isPatient = useAuth().user?.role === 'patient';
  const mine = useMyMemberships({ enabled: isPatient });
  const current = mine.data?.find((m) => m.status === 'active');

  return (
    <div className="space-y-8 sm:space-y-12">
      <PageBanner
        icon={Crown}
        title="Save on every visit"
        text="One plan for discounts on consultations, tests and more at all our branches."
      >
        <div className="flex flex-wrap gap-2">
          {HIGHLIGHTS.map(({ icon, text }) => (
            <BannerChip key={text} icon={icon}>
              {text}
            </BannerChip>
          ))}
        </div>
      </PageBanner>

      {/* Plans */}
      <section aria-labelledby="plans-title" className="space-y-4 sm:space-y-6">
        <div>
          <h2 id="plans-title" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
            Choose your plan
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 sm:mt-2 sm:text-base">
            Every benefit included in a plan is listed on its card.
          </p>
        </div>
        <QueryState
          query={plans}
          isEmpty={(d) => d.items.length === 0}
          empty={<EmptyState title="No plans available right now" />}
        >
          {({ items }) => {
            const bestValueId = items.length > 1 ? cheapestPerDay(items)?.id : undefined;
            return (
              <div className="grid gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
                {items.map((plan) => (
                  <SitePlanCard
                    key={plan.id}
                    plan={plan}
                    featured={plan.id === bestValueId}
                    isCurrent={current?.plan.id === plan.id}
                    renewing={Boolean(current)}
                  />
                ))}
              </div>
            );
          }}
        </QueryState>
      </section>

      {/* How it works */}
      <section aria-labelledby="how-title" className="space-y-4 sm:space-y-6">
        <h2 id="how-title" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          How it works
        </h2>
        <ol className="grid gap-3 sm:grid-cols-3 sm:gap-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="flex gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Icon className="size-5" aria-hidden="true" />
                <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-brand-600 text-[11px] font-semibold text-white ring-2 ring-white">
                  {i + 1}
                </span>
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900 sm:text-base">{title}</span>
                <span className="mt-0.5 block text-xs text-slate-600 sm:text-sm">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <AppPromo
        title="Already a member?"
        icon={BadgePercent}
        text="See your benefits, free visits left and membership dates in your account."
        to="/my-membership"
        cta="My membership"
      />
    </div>
  );
}

/** The plan with the lowest price per day of validity. */
function cheapestPerDay(plans: MembershipPlan[]) {
  return plans.reduce<MembershipPlan | undefined>((best, p) => {
    if (p.validityDays <= 0) return best;
    if (!best) return p;
    return p.price / p.validityDays < best.price / best.validityDays ? p : best;
  }, undefined);
}

/** A pricing card: name and validity, price (with a per-month figure), benefits, join button. */
function SitePlanCard({
  plan,
  featured,
  isCurrent,
  renewing,
}: {
  plan: MembershipPlan;
  featured: boolean;
  /** The signed-in patient's running plan. */
  isCurrent: boolean;
  /** The patient has a running membership: buying is renewing. */
  renewing: boolean;
}) {
  const benefits = describeBenefits(plan.benefits);
  const months = plan.validityDays / 30;
  const perMonth = months > 1 ? Math.round(plan.price / months) : undefined;

  return (
    <article
      className={cn(
        'relative flex flex-col rounded-2xl bg-white p-5 transition-shadow sm:p-6',
        featured
          ? 'shadow-xl shadow-brand-900/10 ring-2 ring-brand-600'
          : 'border border-slate-200 shadow-sm hover:shadow-md',
      )}
    >
      {featured && (
        <span className="absolute -top-3 left-5 inline-flex items-center gap-1 rounded-full bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm sm:left-6">
          <Sparkles className="size-3.5" aria-hidden="true" />
          Best value
        </span>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              'flex size-10 items-center justify-center rounded-xl',
              featured ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700',
            )}
          >
            <Crown className="size-5" aria-hidden="true" />
          </span>
          <h3 className="text-lg font-semibold text-slate-900">{plan.name}</h3>
        </div>
        <span
          className={cn(
            'rounded-full px-2.5 py-1 text-xs font-medium',
            isCurrent ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600',
          )}
        >
          {isCurrent ? 'Your plan' : formatValidity(plan.validityDays)}
        </span>
      </div>

      <div className="mt-5">
        <p className="flex items-baseline gap-1.5">
          <span className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-4xl">
            {formatCurrency(plan.price)}
          </span>
          <span className="text-sm text-slate-500">/ {formatValidity(plan.validityDays)}</span>
        </p>
        {perMonth !== undefined && (
          <p className="mt-1 text-xs text-slate-500">About {formatCurrency(perMonth)} a month</p>
        )}
      </div>

      <ul className="mt-5 flex-1 space-y-3 border-t border-slate-100 pt-5 text-sm">
        {benefits.map((b) => (
          <li key={b.key} className="flex gap-3">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span className="text-slate-700">{b.text}</span>
          </li>
        ))}
      </ul>

      <Link
        to={joinPlanPath(plan.id)}
        className={cn(
          buttonStyles({ variant: featured ? 'primary' : 'secondary', size: 'lg' }),
          'mt-6 h-11 w-full rounded-xl lg:h-11',
        )}
      >
        {renewing ? `Renew with ${plan.name}` : `Join ${plan.name}`}
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </article>
  );
}
