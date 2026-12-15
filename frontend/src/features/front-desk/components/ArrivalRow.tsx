import {
  Banknote,
  Download,
  Eye,
  FlaskConical,
  Stethoscope,
  Undo2,
  UserCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { ActionMenu, Badge, Button, type ActionMenuItem, type BadgeTone } from '@/components/ui';
import { PriorityBadge } from '@/features/appointments';
import { ItemPaymentBadge } from '@/features/payments';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import type { DeskArrival, DeskPart, DeskVisit } from '@/types/api';

import { hasInvoice, LAB_STATE, testCount, VISIT_STATE } from '../desk';

export interface ArrivalActions {
  onView: () => void;
  /** Without parts: everything that can be checked in today. */
  onCheckIn: (parts?: DeskPart[]) => void;
  onUndo: (parts?: DeskPart[]) => void;
  onCollect: () => void;
  onGiveBack: () => void;
  onInvoice: () => void;
}

const day = (date: string) => formatDate(date, { day: 'numeric', month: 'short' });

/** The menu: one "Undo" per part that is checked in, and one for both. */
function menuItems(a: DeskArrival, on: ArrivalActions): ActionMenuItem[] {
  const undo = (label: string, parts?: DeskPart[]) => ({
    label,
    icon: Undo2,
    onSelect: () => on.onUndo(parts),
  });
  const visit = a.visit?.canUndoCheckIn;
  const lab = a.lab?.canUndoCheckIn;
  const both = a.visit && a.lab;
  return [
    ...(hasInvoice(a) ? [{ label: 'Download invoice', icon: Download, onSelect: on.onInvoice }] : []),
    ...(visit && lab ? [undo('Undo check-in (both)')] : []),
    ...(visit ? [undo(both ? 'Undo doctor check-in' : 'Undo check-in', ['visit'])] : []),
    ...(lab ? [undo(both ? 'Undo lab check-in' : 'Undo check-in', ['lab'])] : []),
  ];
}

/** One person at the desk with everything in their booking: a doctor visit, lab tests, or both. */
export function ArrivalRow({
  arrival: a,
  today,
  busy,
  ...on
}: { arrival: DeskArrival; today: string; busy: boolean } & ArrivalActions) {
  const { visit, lab } = a;
  const inactive = a.state === 'cancelled' || a.state === 'missed' || a.state === 'expired';
  // Both can be checked in: the big button does both, the small ones only their own part.
  const choice = Boolean(visit?.canCheckIn && lab?.canCheckIn);
  const menu = menuItems(a, on);

  return (
    <li
      className={cn(
        'flex flex-col gap-3 px-4 py-3.5',
        // Fixed columns on a wide screen, so every row lines up.
        'xl:grid xl:grid-cols-[11rem_minmax(0,1fr)_auto] xl:items-center xl:gap-4',
      )}
    >
      <div className="min-w-0">
        <p className={cn('font-medium break-words', inactive ? 'text-slate-500' : 'text-slate-900')}>
          {a.name}
          {visit && <PriorityBadge priority={visit.priority} />}
        </p>
        <p className="text-xs break-words text-slate-500">
          {[a.phone, a.bookingNo, a.bookedUnder && `with ${a.bookedUnder}`].filter(Boolean).join(' · ')}
        </p>
        {a.partlyDone && (
          <Badge tone="info" className="mt-1">
            Partly done
          </Badge>
        )}
      </div>

      <ul className="min-w-0 space-y-2.5">
        {visit && (
          <Part
            icon={Stethoscope}
            number={visit.token}
            numberLabel="Token"
            title={visit.doctor.name}
            payment={['cancelled', 'missed', 'expired'].includes(visit.state) ? undefined : visit.payment}
            state={VISIT_STATE[visit.state]}
            only={
              choice && (
                <OnlyButton
                  disabled={busy}
                  label={`Check in ${a.name} for the doctor only`}
                  onClick={() => on.onCheckIn(['visit'])}
                >
                  Doctor only
                </OnlyButton>
              )
            }
          >
            {visit.date !== today && `${day(visit.date)}, `}
            {formatTimeOfDay(visit.time)} · {visit.department.name}
            {visit.validUntil && (
              <span className="text-amber-700"> · valid until {day(visit.validUntil)}</span>
            )}
          </Part>
        )}
        {lab && (
          <Part
            icon={FlaskConical}
            number={lab.ticketNo}
            numberLabel="Lab ticket"
            title={lab.tests > 0 ? testCount(lab.tests) : 'Lab tests'}
            payment={lab.state === 'cancelled' ? undefined : lab.payment}
            state={LAB_STATE[lab.state]}
            only={
              lab.canCheckIn &&
              (choice || lab.early) && (
                <OnlyButton
                  disabled={busy}
                  label={`Check in ${a.name} for the lab only`}
                  onClick={() => on.onCheckIn(['lab'])}
                >
                  {lab.early && !choice ? 'Do it today' : 'Lab only'}
                </OnlyButton>
              )
            }
          >
            Sample {lab.date === today ? 'today' : day(lab.date)}
            {lab.collectionWindow === 'fasting_morning' && lab.state === 'expected' && ' · morning'}
            {lab.fastingHours && (lab.state === 'expected' || lab.state === 'waiting') && (
              <span className="text-amber-700"> · {lab.fastingHours} h fasting</span>
            )}
            {lab.validUntil && lab.state === 'expected' && (
              <span className="text-amber-700"> · valid until {day(lab.validUntil)}</span>
            )}
          </Part>
        )}
      </ul>

      <div className="flex flex-wrap items-center gap-2 xl:w-76 xl:justify-end xl:gap-1.5">
        <Button size="sm" variant="ghost" aria-label={`View details of ${a.name}`} onClick={on.onView}>
          <Eye className="size-4" aria-hidden="true" />
          <span className="xl:hidden">View</span>
        </Button>
        {a.refundDue > 0 && (
          <Button
            size="sm"
            variant="secondary"
            className="max-sm:flex-1"
            aria-label={`Give ${formatCurrency(a.refundDue)} back to ${a.name}`}
            disabled={busy}
            onClick={on.onGiveBack}
          >
            <Banknote className="size-4" aria-hidden="true" />
            Give back {formatCurrency(a.refundDue)}
          </Button>
        )}
        {a.due > 0 && (
          <Button
            size="sm"
            variant="secondary"
            className="max-sm:flex-1"
            aria-label={`Collect ${formatCurrency(a.due)} from ${a.name}`}
            onClick={on.onCollect}
          >
            <Wallet className="size-4" aria-hidden="true" />
            Collect {formatCurrency(a.due)}
          </Button>
        )}
        {a.canCheckIn && (
          <Button
            size="sm"
            className="max-sm:flex-1"
            aria-label={`Check in ${a.name}`}
            disabled={busy}
            onClick={() => on.onCheckIn()}
          >
            <UserCheck className="size-4" aria-hidden="true" />
            Check in
          </Button>
        )}
        {menu.length > 0 && <ActionMenu label={`More actions for ${a.name}`} disabled={busy} items={menu} />}
      </div>
    </li>
  );
}

function OnlyButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded py-1 text-xs font-medium whitespace-nowrap text-brand-700 hover:underline disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function Part({
  icon: Icon,
  number,
  numberLabel,
  title,
  payment,
  state,
  only,
  children,
}: {
  icon: LucideIcon;
  /** The token or lab ticket; a dash until there is one. */
  number?: number;
  numberLabel: string;
  title: string;
  /** Left out for a part that won't happen. */
  payment?: DeskVisit['payment'];
  state: { label: string; tone: BadgeTone; icon: LucideIcon };
  only: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[2.5rem_minmax(0,1fr)_4.5rem_6.25rem_4.75rem]">
      <span className="tabular inline-flex h-8 min-w-10 items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-1.5 font-mono text-sm font-semibold text-slate-700">
        {number === undefined ? (
          <span className="text-slate-300" aria-hidden="true">
            –
          </span>
        ) : (
          <>
            <span className="sr-only">{numberLabel} </span>
            {number}
          </>
        )}
      </span>
      <div className="min-w-0">
        <p className="flex items-start gap-1.5 text-sm text-slate-800">
          <Icon className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="min-w-0 break-words">{title}</span>
        </p>
        <p className="text-xs text-slate-500">{children}</p>
      </div>
      <span className="flex max-sm:col-start-2 max-sm:row-start-2">
        {payment && <ItemPaymentBadge status={payment === 'nothing_to_pay' ? 'waived' : payment} />}
      </span>
      <Badge tone={state.tone} icon={state.icon} className="max-sm:col-start-3 max-sm:row-start-1">
        {state.label}
      </Badge>
      <span className="flex justify-end max-sm:col-start-3 max-sm:row-start-2">{only}</span>
    </li>
  );
}
