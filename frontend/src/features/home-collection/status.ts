import type { BadgeTone } from '@/components/ui';

import type {
  AttentionFilter,
  FailureReason,
  HomeCollectionPaymentStatus,
  HomeCollectionStatus,
  IdProofType,
  RejectionReason,
  SampleStatus,
} from './api';

type Style = { label: string; tone: BadgeTone };

export const BOOKING_STATUS: Record<HomeCollectionStatus, Style & { patientLabel?: string }> = {
  pending_payment: { label: 'Awaiting payment', tone: 'warning' },
  confirmed: { label: 'Needs approval', tone: 'warning', patientLabel: 'Waiting for approval' },
  approved: { label: 'Approved', tone: 'info' },
  assigned: { label: 'Technician assigned', tone: 'info' },
  on_the_way: { label: 'On the way', tone: 'info' },
  reached: { label: 'Technician reached', tone: 'info' },
  collected: { label: 'Sample collected', tone: 'success' },
  partially_collected: { label: 'Partly collected', tone: 'warning' },
  collection_failed: { label: 'Collection failed', tone: 'danger' },
  at_lab: { label: 'At the lab', tone: 'info' },
  processing: { label: 'Processing', tone: 'info' },
  recollection_required: { label: 'New sample needed', tone: 'warning' },
  partial_report: { label: 'Some reports ready', tone: 'success' },
  completed: { label: 'Reports ready', tone: 'success' },
  reschedule_required: { label: 'Needs a new time', tone: 'warning' },
  moved_to_lab: { label: 'Moved to lab visit', tone: 'info', patientLabel: 'Visiting the lab instead' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  rejected: { label: 'Rejected', tone: 'danger' },
  expired: { label: 'Expired (unpaid)', tone: 'neutral' },
};

export const BOOKING_STATUS_OPTIONS = Object.entries(BOOKING_STATUS).map(([value, { label }]) => ({
  value,
  label,
}));

export const PAYMENT_STATUS: Record<HomeCollectionPaymentStatus, Style> = {
  unpaid: { label: 'Unpaid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  refund_pending: { label: 'Refund pending', tone: 'warning' },
  partially_refunded: { label: 'Partly refunded', tone: 'info' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

export const PAYMENT_STATUS_OPTIONS = Object.entries(PAYMENT_STATUS).map(([value, { label }]) => ({
  value,
  label,
}));

export const SAMPLE_STATUS: Record<SampleStatus, Style> = {
  pending_collection: { label: 'To collect', tone: 'neutral' },
  collected: { label: 'Collected', tone: 'info' },
  not_collected: { label: 'Not collected', tone: 'danger' },
  received: { label: 'Received at lab', tone: 'info' },
  processing: { label: 'Processing', tone: 'info' },
  processing_completed: { label: 'Processed', tone: 'success' },
  report_generated: { label: 'Report generated', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const SAMPLE_STATUS_OPTIONS = Object.entries(SAMPLE_STATUS).map(([value, { label }]) => ({
  value,
  label,
}));

export const FAILURE_REASON: Record<FailureReason, string> = {
  patient_unavailable: 'Patient not available',
  incorrect_address: 'Address incorrect / not found',
  patient_refused: 'Patient refused',
  fasting_not_followed: 'Fasting / preparation not followed',
  collection_unsuccessful: 'Could not draw the sample',
  other: 'Other',
};

export const REJECTION_REASON: Record<RejectionReason, string> = {
  insufficient: 'Insufficient quantity',
  damaged: 'Container damaged / leaked',
  contaminated: 'Contaminated',
  incorrectly_labelled: 'Label missing or wrong',
  unsuitable: 'Unsuitable (haemolysed, clotted…)',
  other: 'Other',
};

export const ID_PROOF: Record<IdProofType, string> = {
  aadhaar: 'Aadhaar',
  pan: 'PAN card',
  driving_licence: 'Driving licence',
  passport: 'Passport',
  voter_id: 'Voter ID',
  other: 'Other',
};

export const ATTENTION: Record<AttentionFilter, string> = {
  needs_approval: 'Needs approval',
  unassigned: 'No technician yet',
  late: 'Technician late',
  failed: 'Failed visits',
  reschedule: 'Need a new time',
  recollection: 'New sample needed',
  delayed_reports: 'Reports overdue',
  refunds: 'Refunds to settle',
};

export const REPORT_STATUS: Record<'uploaded' | 'approved' | 'rejected', Style> = {
  uploaded: { label: 'Not released yet', tone: 'warning' },
  approved: { label: 'Released', tone: 'success' },
  rejected: { label: 'Removed', tone: 'danger' },
};

/** Patient tracker steps. */
export const PATIENT_FLOW: Array<{ key: string; label: string; statuses: HomeCollectionStatus[] }> = [
  {
    key: 'booked',
    label: 'Booked',
    statuses: ['pending_payment', 'confirmed', 'approved', 'reschedule_required'],
  },
  {
    key: 'assigned',
    label: 'Technician',
    statuses: ['assigned', 'on_the_way', 'reached', 'collection_failed'],
  },
  {
    key: 'collected',
    label: 'Collected',
    statuses: ['collected', 'partially_collected', 'recollection_required'],
  },
  { key: 'lab', label: 'At the lab', statuses: ['at_lab', 'processing', 'partial_report'] },
  { key: 'report', label: 'Report', statuses: ['completed'] },
];

export const CLOSED: HomeCollectionStatus[] = ['moved_to_lab', 'cancelled', 'rejected', 'expired'];

/** Timeline entry names → words. Unknown ones fall back to a tidied version of the name. */
export const ACTIVITY_LABEL: Record<string, string> = {
  created: 'Booking placed',
  payment_received: 'Payment received',
  confirmed: 'Booking received',
  approved: 'Approved by the hospital',
  rejected: 'Rejected',
  technician_assigned: 'Technician assigned',
  technician_reassigned: 'Technician changed',
  technician_unassigned: 'Technician removed',
  on_the_way: 'Technician on the way',
  reached: 'Technician reached',
  delayed: 'Technician running late',
  collected: 'Samples collected',
  partially_collected: 'Some samples collected',
  collection_failed: 'Collection unsuccessful',
  moved_to_lab: 'Moved to a hospital lab visit',
  at_lab: 'Samples handed to the lab',
  sample_received: 'Sample received at lab',
  sample_processing: 'Sample processing',
  sample_processing_completed: 'Sample processed',
  sample_report_generated: 'Report generated for sample',
  status_changed: 'Status updated',
  payment_not_recorded: 'Payment could not be recorded',
  sample_rejected: 'Sample rejected by lab',
  report_uploaded: 'Report uploaded',
  report_approved: 'Report released',
  report_rejected: 'Report removed',
  rescheduled: 'Rescheduled',
  reschedule_required: 'New time needed',
  cancelled: 'Cancelled',
  expired: 'Expired (not paid in time)',
  refund_requested: 'Refund started',
  refund_processed: 'Refund processed',
  refund_failed: 'Refund failed',
};

export const activityLabel = (action: string) =>
  ACTIVITY_LABEL[action] ?? action.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export const formatSlot = (slot: { start: string; end: string }) => {
  const fmt = (t: string) => {
    const [h = 0, m = 0] = t.split(':').map(Number);
    return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'PM' : 'AM'}`;
  };
  return `${fmt(slot.start)} – ${fmt(slot.end)}`;
};

export const addressText = (a: {
  houseNo: string;
  street: string;
  locality: string;
  city: string;
  pincode: string;
  landmark?: string;
}) =>
  [a.houseNo, a.street, a.locality, a.landmark && `near ${a.landmark}`, `${a.city} ${a.pincode}`]
    .filter(Boolean)
    .join(', ');

export const mapsLink = (a: Parameters<typeof addressText>[0]) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText(a))}`;
