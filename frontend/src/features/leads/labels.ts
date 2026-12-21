import type { BadgeTone } from '@/components/ui';
import { formatMobile } from '@/lib/format';

import type { LeadService, LeadStatus, LeadStep } from './api';

export const LEAD_STATUS: Record<LeadStatus, { label: string; tone: BadgeTone }> = {
  in_progress: { label: 'Booking now', tone: 'info' },
  abandoned: { label: 'Left unfinished', tone: 'warning' },
  payment_pending: { label: 'Waiting for payment', tone: 'warning' },
  payment_failed: { label: 'Payment failed', tone: 'danger' },
  slot_lost: { label: 'Time lost, refunded', tone: 'danger' },
  converted: { label: 'Booked', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
};

/** A normalised number reads better spaced; one typed some other way is shown as it is. */
export const leadPhoneText = (phone: string) =>
  /^(\+\d{1,3})?\d{10}$/.test(phone) ? formatMobile(phone) : phone;

/** The last step they reached. */
export const LEAD_STEP: Record<LeadStep, string> = {
  details: 'Patient details',
  service: 'Choosing a service',
  schedule: 'Choosing a time',
  membership: 'Membership and review',
  payment: 'Payment',
};

/** The services, as the booking form offers them. A hospital visit is with a chosen doctor or any free one. */
export const SERVICE_LABEL: Record<LeadService, string> = {
  doctor: 'Hospital Visit',
  hospital: 'Hospital Visit (any available doctor)',
  home_visit: 'Doctor Home Visit',
  video: 'Video Consultation',
  lab_test: 'Lab Test',
  home_sample: 'Home Sample Collection',
};
