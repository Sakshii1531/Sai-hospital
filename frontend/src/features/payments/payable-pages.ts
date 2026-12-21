import type { PaymentPurpose } from '@/types/api';

/** Per kind of item: where the patient sees it, and what to do when not paying online. */
export const PAYABLE_PAGES: Record<
  PaymentPurpose,
  { noun: string; listPath: string; listLabel: string; counterHint: string }
> = {
  appointment: {
    noun: 'Appointment',
    listPath: '/my-appointments',
    listLabel: 'My appointments',
    counterHint: 'Pay at the reception when you arrive for your visit.',
  },
  lab_order: {
    noun: 'Lab order',
    // A lab order just paid has no report yet: the page lists the orders (and their reports, once ready).
    listPath: '/my-reports',
    listLabel: 'Lab tests',
    counterHint: 'Pay at the lab counter when you give your sample.',
  },
  home_collection: {
    noun: 'Home collection',
    listPath: '/my-home-collections',
    listLabel: 'My home collections',
    counterHint: 'Pay the technician when they collect your sample.',
  },
  home_visit: {
    noun: 'Doctor home visit',
    listPath: '/my-home-visits',
    listLabel: 'My home visits',
    counterHint: 'A home visit is paid online only.',
  },
  combined: {
    noun: 'Doctor visit + lab tests',
    listPath: '/my-appointments',
    listLabel: 'My appointments',
    counterHint: 'Pay at the reception when you arrive for your visit.',
  },
  membership: {
    noun: 'Membership',
    listPath: '/my-membership',
    listLabel: 'My membership',
    counterHint: 'Ask at the reception desk to pay for your plan.',
  },
};

export const isPaymentPurpose = (v: string | undefined): v is PaymentPurpose =>
  v !== undefined && v in PAYABLE_PAGES;

/** The "pay for this" screen of an item. */
export const payPath = (purpose: PaymentPurpose, referenceId: string) => `/pay/${purpose}/${referenceId}`;
