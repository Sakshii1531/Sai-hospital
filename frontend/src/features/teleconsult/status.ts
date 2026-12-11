import {
  CalendarCheck,
  CircleCheck,
  CircleX,
  Clock,
  Hourglass,
  PhoneOff,
  TimerOff,
  UserX,
  Video,
  type LucideIcon,
} from 'lucide-react';

import type { BadgeTone } from '@/components/ui';
import { formatCurrency } from '@/lib/format';
import type { Consultation, ConsultationStatus } from '@/types/api';

export const CONSULTATION_STATUS: Record<
  ConsultationStatus,
  { label: string; tone: BadgeTone; icon: LucideIcon; /** What the patient sees under it. */ hint: string }
> = {
  awaiting_payment: {
    label: 'Awaiting payment',
    tone: 'warning',
    icon: Clock,
    hint: 'Pay to confirm your slot. It is held for a few minutes only.',
  },
  expired: {
    label: 'Not confirmed',
    tone: 'neutral',
    icon: TimerOff,
    hint: 'The payment was not completed in time, so the slot was released.',
  },
  scheduled: {
    label: 'Confirmed',
    tone: 'info',
    icon: CalendarCheck,
    hint: 'You can join from a few minutes before the start.',
  },
  waiting: {
    label: 'In waiting room',
    tone: 'warning',
    icon: Hourglass,
    hint: 'The patient is waiting for the doctor to join.',
  },
  in_progress: { label: 'In progress', tone: 'success', icon: Video, hint: 'The consultation is under way.' },
  completed: { label: 'Completed', tone: 'success', icon: CircleCheck, hint: 'The consultation is complete.' },
  missed: { label: 'Missed', tone: 'neutral', icon: UserX, hint: 'The patient did not join.' },
  doctor_unavailable: {
    label: 'Doctor unavailable',
    tone: 'danger',
    icon: PhoneOff,
    hint: 'Pick a new time free of charge, or cancel for a full refund.',
  },
  cancelled: { label: 'Cancelled', tone: 'danger', icon: CircleX, hint: 'This consultation was cancelled.' },
};

export const CONSULTATION_STATUS_OPTIONS = Object.entries(CONSULTATION_STATUS).map(([value, { label }]) => ({
  value,
  label,
}));

/** "₹800 refunded", "₹400 refund being processed"... or null when there is no refund. */
export function refundLabel(refund: Consultation['refund']): string | null {
  if (!refund || refund.amount <= 0) return null;
  const amount = formatCurrency(refund.amount);
  switch (refund.status) {
    case 'processed':
      return `${amount} refunded`;
    case 'manual':
      return `${amount} to be refunded by the hospital`;
    case 'pending':
    case 'failed':
      return `${amount} refund being processed`;
    default:
      return null;
  }
}

/** What a patient's cancellation would refund, in words, for the confirmation dialog. */
export function cancelRefundText(c: Pick<Consultation, 'status' | 'cancelRefundAmount' | 'cancelRefundPercent' | 'appointment'>) {
  if (c.status === 'awaiting_payment') return 'Nothing has been paid, so there is nothing to refund.';
  if (c.appointment.paymentStatus !== 'paid') return 'This consultation was free, so there is nothing to refund.';
  if (c.cancelRefundAmount <= 0) return 'Under the hospital policy, no refund is due for a cancellation this late.';
  if (c.cancelRefundPercent >= 100) return `You will get a full refund of ${formatCurrency(c.cancelRefundAmount)}.`;
  return `Under the hospital policy you will get ${formatCurrency(c.cancelRefundAmount)} back (${c.cancelRefundPercent}% of the fee).`;
}

/** "Starts in 1 h 5 min", "Starts in 3 min", "Started 4 min ago" (for the join card). */
export function startsInLabel(startsAt: string, now = new Date()) {
  const diff = Math.round((new Date(startsAt).getTime() - now.getTime()) / 60_000);
  const span = (m: number) => {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return h ? `${h} h${rest ? ` ${rest} min` : ''}` : `${m} min`;
  };
  if (diff > 0) return `Starts in ${span(diff)}`;
  if (diff === 0) return 'Starting now';
  return `Started ${span(-diff)} ago`;
}

/** mm:ss left of a payment hold ("04:59"), or null once it has run out. */
export function holdCountdown(holdExpiresAt: string | undefined, now = new Date()) {
  if (!holdExpiresAt) return null;
  const ms = new Date(holdExpiresAt).getTime() - now.getTime();
  if (ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Statuses the patient sees under "Upcoming" (the API's "upcoming" scope). */
export const isOpenConsultation = (status: ConsultationStatus) =>
  status === 'awaiting_payment' ||
  status === 'scheduled' ||
  status === 'waiting' ||
  status === 'in_progress' ||
  status === 'doctor_unavailable';

export const formatBytes = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** How long after completing the doctor may still revise the prescription (as the server). */
export const PRESCRIPTION_EDIT_HOURS = 72;

/** Whether the doctor may still write or revise the prescription: during the call or soon after. */
export function canEditPrescription(c: Pick<Consultation, 'status' | 'completedAt'>, now = new Date()) {
  if (c.status === 'in_progress') return true;
  if (c.status !== 'completed' || !c.completedAt) return false;
  return now.getTime() - new Date(c.completedAt).getTime() <= PRESCRIPTION_EDIT_HOURS * 3_600_000;
}
