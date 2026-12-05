import { BadgeCheck, LogIn } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { Alert, Button, buttonStyles, Card, PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { useContacts } from '@/features/settings';
import {
  describeBenefits,
  PATIENT_MEMBERSHIP_PAGE,
  PatientPlanList,
  useMyMemberships,
  usePurchaseMembership,
} from '@/features/memberships';
import { usePaymentConfig, usePayOnline } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import type { Membership } from '@/types/api';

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
    <Card className="border-brand-200 bg-brand-50 p-5">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
          <BadgeCheck className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="font-semibold">{m.plan.name} member</p>
          <p className="text-sm text-slate-600">Valid until {m.endsAt && formatDate(m.endsAt)}</p>
        </div>
      </div>
      <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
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
          Show this membership at the billing or pharmacy counter for your hospitalisation and pharmacy
          discounts.
        </p>
      )}
    </Card>
  );
}

export function MembershipPage() {
  const { user } = useAuth();
  const isPatient = user?.role === 'patient';
  const location = useLocation();
  const mine = useMyMemberships({ enabled: isPatient });
  const config = usePaymentConfig();
  const purchase = usePurchaseMembership();
  const pay = usePayOnline();

  const active = mine.data?.find((m) => m.status === 'active');
  const online = config.data?.onlineEnabled;
  const busyPlanId = purchase.isPending || pay.isPending ? purchase.variables?.planId : undefined;
  const error = purchase.error ?? pay.error;

  const buy = (planId: string) =>
    purchase.mutate(
      { planId },
      { onSuccess: (membership) => pay.mutate({ purpose: 'membership', referenceId: membership.id }) },
    );

  return (
    <div className="space-y-6">
      <PageHeader {...PATIENT_MEMBERSHIP_PAGE} hideTitleOnMobile />
      {active && <CurrentMembership membership={active} />}
      {pay.isSuccess && pay.data && (
        <Alert tone="success">Payment received. Your membership is now active.</Alert>
      )}
      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
      {!active && config.data && !online && (
        <Alert tone="info">
          Ask at the reception desk to join a plan. Online purchase is not available right now.
        </Alert>
      )}
      <PatientPlanList
        footer={(plan) =>
          online &&
          !active &&
          (!isPatient ? (
            <Link
              to="/app/login"
              state={{ from: location.pathname + location.search }}
              className={cn(buttonStyles({ variant: 'secondary' }), 'w-full')}
            >
              <LogIn className="size-4" aria-hidden="true" />
              Sign in to buy
            </Link>
          ) : (
            <Button
              className="w-full"
              isLoading={busyPlanId === plan.id}
              disabled={busyPlanId !== undefined}
              onClick={() => buy(plan.id)}
            >
              Buy now
            </Button>
          ))
        }
      />
    </div>
  );
}
