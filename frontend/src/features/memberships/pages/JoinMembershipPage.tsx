import { ArrowLeft, CalendarCheck, Crown, IdCard, Lock, ShieldCheck, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, Card } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { usePaymentConfig, usePayOnline } from '@/features/payments';
import { getErrorMessage, toApiError } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Membership, MembershipPlan } from '@/types/api';

import { usePlan } from '../api';
import { describeBenefits, formatValidity } from '../benefits';
import { useMyMemberships, usePurchaseMembership } from '../memberships.api';

const DAY_MS = 86_400_000;

/**
 * Checkout for one plan, reached from "Join" on a plan (signing in first if needed, then back
 * here). Says what the patient gets, from when to when and for whom, then takes the payment in one
 * step. With a membership running it is an early renewal that starts when the current one ends.
 */
export function JoinMembershipPage() {
  const { planId } = useParams<{ planId: string }>();
  const plan = usePlan(planId);
  const mine = useMyMemberships();

  return (
    <div className="space-y-6">
      <Link
        to="/membership"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        All plans
      </Link>
      {plan.isError && toApiError(plan.error).status === 404 ? (
        <EmptyState
          title="This plan could not be found"
          description="It may have been removed. Choose from the plans on offer."
          action={
            <Link to="/membership" className={buttonStyles()}>
              See plans
            </Link>
          }
        />
      ) : (
        <QueryState query={plan}>
          {(p) =>
            !p.isActive ? (
              <EmptyState
                title={`${p.name} is no longer offered`}
                description="Choose one of the plans on offer instead."
                action={
                  <Link to="/membership" className={buttonStyles()}>
                    See plans
                  </Link>
                }
              />
            ) : (
              <QueryState query={mine}>{(list) => <Checkout plan={p} memberships={list} />}</QueryState>
            )
          }
        </QueryState>
      )}
    </div>
  );
}

function Checkout({ plan, memberships }: { plan: MembershipPlan; memberships: Membership[] }) {
  const { user } = useAuth();
  const config = usePaymentConfig();
  const navigate = useNavigate();
  const purchase = usePurchaseMembership();
  const pay = usePayOnline();
  const [today] = useState(() => Date.now());

  const active = memberships.find((m) => m.status === 'active');
  const upcoming = memberships.find((m) => m.status === 'upcoming');
  const renewing = Boolean(active);
  const startsAt = active?.endsAt ? Date.parse(active.endsAt) : today;
  const endsAt = startsAt + plan.validityDays * DAY_MS;
  const memberNo = active?.memberNo ?? memberships.find((m) => m.memberNo)?.memberNo;
  const online = config.data?.onlineEnabled;
  const busy = purchase.isPending || pay.isPending;
  const error = purchase.error ?? pay.error;

  const checkout = () =>
    purchase.mutate(
      { planId: plan.id },
      {
        onSuccess: (membership) => {
          // A free plan is active already: there is nothing to pay.
          if (membership.status !== 'pending') void navigate('/my-membership');
          else pay.mutate({ purpose: 'membership', referenceId: membership.id });
        },
      },
    );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {/* What they get */}
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white">
            <Crown className="size-6" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {renewing ? `Renew with ${plan.name}` : `Join ${plan.name}`}
            </h1>
            <p className="text-sm text-slate-600">
              {formatCurrency(plan.price)} for {formatValidity(plan.validityDays)}
            </p>
          </div>
        </div>

        {upcoming && (
          <Alert tone="info" title="Your renewal is already booked">
            {upcoming.plan.name} starts on {upcoming.startsAt && formatDate(upcoming.startsAt)}. You can buy
            another plan after it begins.{' '}
            <Link to="/my-membership" className="font-semibold underline">
              See my membership
            </Link>
          </Alert>
        )}
        {active && !upcoming && (
          <Alert
            tone="info"
            title={`You are a ${active.plan.name} member until ${formatDate(active.endsAt!)}`}
          >
            This plan starts when your current one ends, so you keep every day you have left.
            {active.plan.name !== plan.name && ` Your ${active.plan.name} benefits apply until then.`}
          </Alert>
        )}

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">Included in {plan.name}</h2>
          <ul className="mt-3 grid gap-2.5 text-sm sm:grid-cols-2">
            {describeBenefits(plan.benefits).map((b) => (
              <li key={b.key} className="flex gap-2.5">
                <b.icon className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
                <span className="text-slate-700">{b.text}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="divide-y divide-slate-100">
          <Fact icon={CalendarCheck} label="Valid">
            {formatDate(new Date(startsAt).toISOString())} – {formatDate(new Date(endsAt).toISOString())}
            {renewing && <span className="text-slate-500"> (after your current membership)</span>}
          </Fact>
          <Fact icon={Users} label="Member">
            {user?.name ?? 'You'}. Benefits apply to your own bookings; family members you book for pay the
            usual price.
          </Fact>
          <Fact icon={IdCard} label="Member ID and card">
            {memberNo ? (
              <>
                You keep your member ID <span className="font-mono font-semibold">{memberNo}</span>.
              </>
            ) : (
              'Given as soon as you pay, with a digital membership card in your account.'
            )}
          </Fact>
        </Card>
      </div>

      {/* Order summary */}
      <Card className="space-y-4 p-5 lg:sticky lg:top-24">
        <h2 className="text-base font-semibold text-slate-900">Summary</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-slate-600">
              {plan.name} · {formatValidity(plan.validityDays)}
            </dt>
            <dd className="tabular font-medium text-slate-900">{formatCurrency(plan.price)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-slate-100 pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular">{formatCurrency(plan.price)}</dd>
          </div>
        </dl>

        {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
        {config.data && !online ? (
          <Alert tone="info">
            Online payment is not available right now. Ask at the reception desk to{' '}
            {renewing ? 'renew' : 'join'}: they can activate {plan.name} for you there.
          </Alert>
        ) : (
          <Button
            className="w-full"
            size="lg"
            isLoading={busy}
            disabled={Boolean(upcoming) || !config.data}
            onClick={checkout}
          >
            <Lock className="size-4" aria-hidden="true" />
            Pay {formatCurrency(plan.price)}
          </Button>
        )}
        <p className="flex gap-2 text-xs text-slate-500">
          <ShieldCheck className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          Secure payment. Your membership is active the moment the payment goes through, and the receipt is in
          My bills.
        </p>
        <Link to="/membership" className={cn(buttonStyles({ variant: 'ghost' }), 'w-full')}>
          Choose a different plan
        </Link>
      </Card>
    </div>
  );
}

function Fact({ icon: Icon, label, children }: { icon: typeof Users; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 px-5 py-3.5 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
      <div>
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="text-slate-800">{children}</p>
      </div>
    </div>
  );
}
