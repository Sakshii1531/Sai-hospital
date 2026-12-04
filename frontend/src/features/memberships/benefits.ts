import {
  Ambulance,
  BedDouble,
  CalendarClock,
  FlaskConical,
  HeartPulse,
  Pill,
  Stethoscope,
  Ticket,
  type LucideIcon,
} from 'lucide-react';

import { formatCurrency } from '@/lib/format';
import type { BenefitKey, MembershipPlan, PlanBenefit } from '@/types/api';

type Kind = 'discount' | 'count' | 'flag';

interface BenefitInfo {
  kind: Kind;
  /** Checkbox label in the plan form. */
  label: string;
  /** Under the checkbox: what it does in the system. */
  help: string;
  icon: LucideIcon;
  /** Short form for staff tables. */
  short: (b: PlanBenefit) => string;
  /** The line patients see on a plan. */
  describe: (b: PlanBenefit) => string;
}

const amount = (b: PlanBenefit) => (b.type === 'percent' ? `${b.value}%` : formatCurrency(b.value ?? 0));
const times = (n: number | undefined, one: string, many: string) => `${n ?? 0} ${n === 1 ? one : many}`;

/**
 * The fixed benefit catalogue, in display order. Keys and rules come from the API
 * (`Record<BenefitKey, …>` fails to compile if the server adds a benefit not listed here).
 */
export const BENEFITS: Record<BenefitKey, BenefitInfo> = {
  consultation_discount: {
    kind: 'discount',
    label: 'Discount on consultations',
    help: 'Taken off the doctor’s fee automatically when the member books.',
    icon: Stethoscope,
    short: (b) => `Consultation ${amount(b)} off`,
    describe: (b) =>
      b.type === 'percent'
        ? `${b.value}% off doctor and specialist consultations`
        : `${amount(b)} off every doctor consultation`,
  },
  diagnostics_discount: {
    kind: 'discount',
    label: 'Discount on medical tests',
    help: 'Taken off lab orders automatically (blood tests, X-ray, MRI, CT scan…).',
    icon: FlaskConical,
    short: (b) => `Tests ${amount(b)} off`,
    describe: (b) =>
      b.type === 'percent'
        ? `${b.value}% off medical tests: blood tests, X-ray, MRI, CT scan and more`
        : `${amount(b)} off every lab test order`,
  },
  hospitalisation_discount: {
    kind: 'discount',
    label: 'Discount on hospitalisation',
    help: 'Room, surgery and treatment charges. Shown to staff to apply on the hospital bill.',
    icon: BedDouble,
    short: (b) => `Hospitalisation ${amount(b)} off`,
    describe: (b) =>
      b.type === 'percent'
        ? `${b.value}% off hospitalisation: room, surgery and treatment charges`
        : `${amount(b)} off hospitalisation bills`,
  },
  pharmacy_discount: {
    kind: 'discount',
    label: 'Pharmacy discount',
    help: 'Savings on prescribed medicines. Shown to staff to apply at the pharmacy.',
    icon: Pill,
    short: (b) => `Pharmacy ${amount(b)} off`,
    describe: (b) =>
      b.type === 'percent' ? `${b.value}% off prescribed medicines` : `${amount(b)} off pharmacy bills`,
  },
  free_consultations: {
    kind: 'count',
    label: 'Free consultations',
    help: 'Used automatically when the member books, before any discount.',
    icon: Ticket,
    short: (b) => times(b.value, 'free visit', 'free visits'),
    describe: (b) => times(b.value, 'free doctor consultation', 'free doctor consultations'),
  },
  free_health_checkups: {
    kind: 'count',
    label: 'Free health check-ups',
    help: 'Per membership period. The front desk marks each one as used on the Members page.',
    icon: HeartPulse,
    short: (b) => times(b.value, 'check-up', 'check-ups'),
    describe: (b) => times(b.value, 'free health check-up', 'free health check-ups'),
  },
  priority_appointments: {
    kind: 'flag',
    label: 'Priority appointments',
    help: 'Member bookings are marked Priority and come first in the day’s queue.',
    icon: CalendarClock,
    short: () => 'Priority',
    describe: () => 'Priority appointments: seen first at the clinic',
  },
  emergency_support: {
    kind: 'flag',
    label: 'Emergency support',
    help: 'Emergency consultation and ambulance service for members.',
    icon: Ambulance,
    short: () => 'Emergency',
    describe: () => 'Emergency support: emergency consultation and ambulance service',
  },
};

export const BENEFIT_KEYS = Object.keys(BENEFITS) as BenefitKey[];

/** What patients see for a plan's (or membership's) benefits, in catalogue order. */
export const describeBenefits = (benefits: PlanBenefit[]) =>
  BENEFIT_KEYS.flatMap((key) => {
    const b = benefits.find((x) => x.key === key);
    return b ? [{ key, icon: BENEFITS[key].icon, text: BENEFITS[key].describe(b) }] : [];
  });

export const planBenefits = (plan: Pick<MembershipPlan, 'benefits'>) =>
  describeBenefits(plan.benefits).map((b) => b.text);

export const findBenefit = (benefits: PlanBenefit[] | undefined, key: BenefitKey) =>
  benefits?.find((b) => b.key === key);

/** Rupees off `amount`: mirrors the server, which has the final word. */
export function discountFor(amountDue: number, benefit: PlanBenefit | undefined) {
  if (!benefit?.type || !benefit.value || amountDue <= 0) return 0;
  const off = benefit.type === 'percent' ? Math.round((amountDue * benefit.value) / 100) : benefit.value;
  return Math.min(amountDue, off);
}

export const formatValidity = (days: number) =>
  days % 365 === 0
    ? `${days / 365} year${days === 365 ? '' : 's'}`
    : days % 30 === 0
      ? `${days / 30} month${days === 30 ? '' : 's'}`
      : `${days} days`;
