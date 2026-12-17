import { BadgeCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

import { useSiteName } from '@/features/settings';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import type { Membership } from '@/types/api';

import { BENEFITS } from '../benefits';
import { memberVerifyUrl } from '../verify-link';

const STATUS_LABEL: Partial<Record<Membership['status'], string>> = {
  active: 'Active',
  upcoming: 'Starts soon',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

/**
 * The digital membership card: tier, member, member ID and validity, with the benefits it carries.
 * Its QR code is a link to the membership check page: a phone camera opens it, and it shows anyone
 * only whether the membership is valid (staff signed in get the full record).
 */
export function MembershipCard({ membership: m, className }: { membership: Membership; className?: string }) {
  const hospital = useSiteName();
  const live = m.status === 'active' || m.status === 'upcoming';
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl p-5 text-white shadow-lg sm:p-6',
        live
          ? 'bg-gradient-to-br from-brand-800 via-brand-700 to-brand-500'
          : 'bg-gradient-to-br from-slate-600 to-slate-500',
        className,
      )}
      aria-label={`${m.plan.name} membership card`}
    >
      <span aria-hidden="true" className="absolute -top-16 -right-16 size-48 rounded-full bg-white/10" />
      <span aria-hidden="true" className="absolute -bottom-20 -left-10 size-44 rounded-full bg-white/5" />

      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-white/75 uppercase">{hospital}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-lg font-semibold">
            <BadgeCheck className="size-5" aria-hidden="true" />
            {m.plan.name} member
          </p>
        </div>
        <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold backdrop-blur">
          {STATUS_LABEL[m.status] ?? m.status}
        </span>
      </div>

      <div className="relative mt-6 flex items-end justify-between gap-4">
        <div className="min-w-0 space-y-3">
          {m.patient.name && (
            <div>
              <p className="text-[11px] tracking-wide text-white/70 uppercase">Member</p>
              <p className="truncate font-semibold">{m.patient.name}</p>
            </div>
          )}
          <div>
            <p className="text-[11px] tracking-wide text-white/70 uppercase">Member ID</p>
            <p className="tabular font-mono text-base font-semibold tracking-wider sm:text-lg">
              {m.memberNo ?? '—'}
            </p>
          </div>
          {m.startsAt && m.endsAt && (
            <div>
              <p className="text-[11px] tracking-wide text-white/70 uppercase">Valid</p>
              <p className="text-sm font-medium">
                {formatDate(m.startsAt)} – {formatDate(m.endsAt)}
              </p>
            </div>
          )}
        </div>
        {m.memberNo && (
          <span className="shrink-0 rounded-xl bg-white p-2">
            <QRCodeSVG
              value={memberVerifyUrl(m.memberNo)}
              size={96}
              level="M"
              title={`QR code to check member ID ${m.memberNo}`}
            />
          </span>
        )}
      </div>

      {m.benefits.length > 0 && (
        <ul className="relative mt-5 flex flex-wrap gap-1.5 border-t border-white/20 pt-4">
          {m.benefits.map((b) => (
            <li key={b.key} className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium">
              {BENEFITS[b.key].short(b)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
