import type { HomeCollection } from './api';

/** What the admin does with a booking. */
export type NextAction = 'approve' | 'assign' | 'visit' | 'upload' | 'release' | 'reschedule';

export interface NextStep {
  /** Where the booking is in the four-step flow (1–4); null when outside it. */
  step: 1 | 2 | 3 | 4 | null;
  /** Short button text, e.g. "Approve". */
  label: string;
  /** One sentence telling the admin what to do. */
  hint: string;
  action: NextAction | null;
}

/** The four steps every home collection goes through, as the admin sees them. */
export const ADMIN_STEPS = [
  { step: 1, title: 'Approve', text: 'Check the tests, address and time, then approve or reject.' },
  {
    step: 2,
    title: 'Assign technician',
    text: 'Choose who goes to collect. The patient sees their name and phone.',
  },
  {
    step: 3,
    title: 'Update the visit',
    text: 'When the technician calls: On the way, Reached, Samples collected, At lab.',
  },
  { step: 4, title: 'Send the report', text: 'Upload the report PDF, then release it to the patient.' },
] as const;

const done = (hint: string): NextStep => ({ step: null, label: '', hint, action: null });

/** The one thing the admin should do next with this booking. */
export function nextStep(b: Pick<HomeCollection, 'status' | 'reports'>): NextStep {
  const unreleased = b.reports.some((r) => r.status === 'uploaded');
  switch (b.status) {
    case 'pending_payment':
      return done('Waiting for the patient to pay. Nothing to do yet.');
    case 'confirmed':
      return { step: 1, label: 'Approve', action: 'approve', hint: ADMIN_STEPS[0].text };
    case 'approved':
      return { step: 2, label: 'Assign technician', action: 'assign', hint: ADMIN_STEPS[1].text };
    case 'assigned':
      return {
        step: 3,
        label: 'Update visit',
        action: 'visit',
        hint: 'When the technician leaves, press "On the way"; at the door, "Reached".',
      };
    case 'on_the_way':
      return {
        step: 3,
        label: 'Update visit',
        action: 'visit',
        hint: 'When the technician reaches the patient, press "Reached".',
      };
    case 'reached':
      return {
        step: 3,
        label: 'Update visit',
        action: 'visit',
        hint: 'When the technician has the samples, press "Samples collected".',
      };
    case 'collected':
    case 'partially_collected':
      return {
        step: 3,
        label: 'Update visit',
        action: 'visit',
        hint: 'When the samples arrive at the lab, press "Samples received at lab".',
      };
    case 'at_lab':
    case 'processing':
    case 'partial_report':
    case 'completed':
      if (unreleased)
        return {
          step: 4,
          label: 'Release report',
          action: 'release',
          hint: 'Check the uploaded report, then press "Release to patient".',
        };
      if (b.status === 'completed') return done('Done: the patient has the reports.');
      return {
        step: 4,
        label: 'Upload report',
        action: 'upload',
        hint: 'When the results are ready, upload the report PDF.',
      };
    case 'collection_failed':
    case 'recollection_required':
    case 'reschedule_required':
      return {
        step: null,
        label: 'Pick a new time',
        action: 'reschedule',
        hint: 'Call the patient and pick a new time for the visit.',
      };
    case 'moved_to_lab':
      return done('The patient gives the sample at the hospital lab instead: see Lab orders.');
    case 'cancelled':
    case 'rejected':
    case 'expired':
      return done('Closed. Nothing to do.');
  }
}
