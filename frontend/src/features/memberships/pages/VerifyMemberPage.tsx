import { BadgeCheck, CircleAlert, Clock, ShieldX } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { useAuth, usePermissions } from '@/features/auth';
import { BrandMark, useSiteName } from '@/features/settings';
import { ApiError } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import type { MemberVerification } from '@/types/api';

import { useVerifyMember } from '../memberships.api';
import { memberVerifyPath } from '../verify-link';

const LOOK: Record<
  MemberVerification['status'],
  { label: string; note: string; icon: typeof BadgeCheck; className: string }
> = {
  active: {
    label: 'Active membership',
    note: 'This member ID is valid today.',
    icon: BadgeCheck,
    className: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  },
  upcoming: {
    label: 'Not started yet',
    note: 'This membership is paid for and starts on the date below.',
    icon: Clock,
    className: 'bg-sky-50 text-sky-800 ring-sky-200',
  },
  expired: {
    label: 'Expired',
    note: 'This membership has ended. Its benefits no longer apply.',
    icon: CircleAlert,
    className: 'bg-amber-50 text-amber-800 ring-amber-200',
  },
  cancelled: {
    label: 'Cancelled',
    note: 'This membership was cancelled. Its benefits no longer apply.',
    icon: ShieldX,
    className: 'bg-red-50 text-red-800 ring-red-200',
  },
};

function Result({ memberNo }: { memberNo: string }) {
  const query = useVerifyMember(memberNo);
  if (query.isPending) return <p className="py-8 text-center text-sm text-slate-500">Checking…</p>;
  if (query.isError) {
    const unknown =
      query.error instanceof ApiError && (query.error.status === 404 || query.error.status === 422);
    return (
      <div className="rounded-xl bg-slate-50 p-5 text-center ring-1 ring-slate-200">
        <ShieldX className="mx-auto size-8 text-slate-500" aria-hidden="true" />
        <p className="mt-2 font-semibold text-slate-900">
          {unknown ? 'No membership found' : "We couldn't check this right now"}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {unknown
            ? `${memberNo} is not a member ID of this hospital. Check the ID on the card.`
            : 'Please try again in a moment.'}
        </p>
      </div>
    );
  }
  const v = query.data;
  const look = LOOK[v.status];
  const Icon = look.icon;
  const until =
    v.status === 'cancelled' ? 'Cancelled on' : v.status === 'expired' ? 'Ended on' : 'Valid until';
  return (
    <div className="space-y-4">
      <div className={cn('flex items-start gap-3 rounded-xl p-4 ring-1', look.className)} role="status">
        <Icon className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-lg font-semibold">{look.label}</p>
          <p className="text-sm">{look.note}</p>
        </div>
      </div>
      <dl className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {[
          ['Member ID', <span className="font-mono font-semibold tracking-wider">{v.memberNo}</span>],
          ['Plan', `${v.plan} membership`],
          v.validFrom && [v.status === 'upcoming' ? 'Starts on' : 'Valid from', formatDate(v.validFrom)],
          v.validUntil && [until, formatDate(v.validUntil)],
          v.renewedUntil && ['Renewed until', formatDate(v.renewedUntil)],
        ]
          .filter((row) => Array.isArray(row))
          .map(([label, value]) => (
            <div key={String(label)} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
              <dt className="text-slate-500">{label}</dt>
              <dd className="text-right text-slate-900">{value}</dd>
            </div>
          ))}
      </dl>
      <p className="text-xs text-slate-500">
        For privacy, this page shows no personal details. Reception can see the full membership record.
      </p>
    </div>
  );
}

/**
 * Where a membership card's QR code leads. It is in the admin panel's session, so a signed-in staff
 * member who may see members goes straight to the full record (benefits left, redeeming a check-up).
 * Everyone else (patients, visitors, other staff) sees only whether the ID is valid, its plan and dates.
 */
export function VerifyMemberPage() {
  const memberNo = (useParams().memberNo ?? '').replace(/\s+/g, '').toUpperCase();
  const { status } = useAuth();
  const { can } = usePermissions();
  const siteName = useSiteName();

  if (status === 'loading') return <PageLoader />;
  if (status === 'authenticated' && can('memberships.view'))
    return <Navigate replace to={`/admin/members?memberNo=${encodeURIComponent(memberNo)}`} />;

  return (
    <main className="flex min-h-dvh items-start justify-center bg-slate-50 px-4 py-10 sm:items-center">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <BrandMark
            className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 font-bold text-white"
            logoClassName="h-10"
          />
          <div className="leading-tight">
            <p className="font-semibold text-slate-900">{siteName}</p>
            <p className="text-sm text-slate-500">Membership check</p>
          </div>
        </div>
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
          <Result memberNo={memberNo} />
        </section>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          {status === 'authenticated' ? (
            <p className="text-slate-600">Your account can't open member records.</p>
          ) : (
            <Link
              to="/admin/login"
              state={{ from: memberVerifyPath(memberNo) }}
              className={buttonStyles({ variant: 'secondary', size: 'sm' })}
            >
              Hospital staff? Sign in for the full record
            </Link>
          )}
          <Link to="/" className="font-medium text-brand-700 hover:underline">
            Go to {siteName}
          </Link>
        </div>
      </div>
    </main>
  );
}
