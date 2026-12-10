import type { MessageTemplate, NotificationEvent } from './settings.model.js';

/** Placeholders a template may use; anything else is left as typed. */
export const TEMPLATE_VARIABLES = [
  'patientName',
  'bookingNo',
  'date',
  'slot',
  'tests',
  'technicianName',
  'technicianPhone',
  'address',
  'reason',
  'amount',
  'etaMinutes',
  'hospitalName',
] as const;
export type TemplateVariables = Partial<Record<(typeof TEMPLATE_VARIABLES)[number], string>>;

/** The wording used until an admin saves their own in Settings. */
export const DEFAULT_TEMPLATES: Record<NotificationEvent, Omit<MessageTemplate, 'event'>> = {
  booking_confirmed: {
    title: 'Home collection booked · {{bookingNo}}',
    body: 'Hi {{patientName}}, your home sample collection request for {{date}}, {{slot}} is received. Tests: {{tests}}. The hospital will review it and confirm shortly.',
  },
  booking_approved: {
    title: 'Booking approved · {{bookingNo}}',
    body: 'Hi {{patientName}}, the hospital has approved your home sample collection for {{date}}, {{slot}}. We will share the technician\'s details once assigned.',
  },
  payment_received: {
    title: 'Payment received · {{bookingNo}}',
    body: 'We received ₹{{amount}} for your home sample collection on {{date}}.',
  },
  technician_assigned: {
    title: 'Technician assigned · {{bookingNo}}',
    body: '{{technicianName}} ({{technicianPhone}}) will collect your sample on {{date}}, {{slot}}.',
  },
  technician_on_the_way: {
    title: 'Technician on the way',
    body: '{{technicianName}} is on the way to collect your sample. Please keep your ID ready.',
  },
  technician_reached: {
    title: 'Technician has arrived',
    body: '{{technicianName}} has reached your address for booking {{bookingNo}}.',
  },
  technician_delayed: {
    title: 'Technician running late',
    body: 'Sorry, {{technicianName}} is running about {{etaMinutes}} minutes late for booking {{bookingNo}}. {{reason}}',
  },
  sample_collected: {
    title: 'Sample collected · {{bookingNo}}',
    body: 'Your sample has been collected and is on its way to our laboratory. We will notify you when the report is ready.',
  },
  collection_failed: {
    title: 'Sample could not be collected · {{bookingNo}}',
    body: 'We could not collect your sample today ({{reason}}). Our team will contact you to arrange a new visit, or you can reschedule from the app.',
  },
  booking_rescheduled: {
    title: 'Collection moved · {{bookingNo}}',
    body: 'Your home sample collection is now on {{date}}, {{slot}}.',
  },
  reschedule_required: {
    title: 'Please pick a new time · {{bookingNo}}',
    body: 'Your collection on {{date}} cannot go ahead ({{reason}}). Please choose a new date and time in the app.',
  },
  booking_cancelled: {
    title: 'Booking cancelled · {{bookingNo}}',
    body: 'Your home sample collection for {{date}} was cancelled. {{reason}}',
  },
  booking_rejected: {
    title: 'Booking declined · {{bookingNo}}',
    body: 'Sorry, we could not accept your home collection booking: {{reason}}. Any payment will be refunded.',
  },
  recollection_required: {
    title: 'New sample needed · {{bookingNo}}',
    body: 'The laboratory needs a fresh sample for {{tests}} ({{reason}}). We will arrange a visit at no extra cost.',
  },
  report_ready: {
    title: 'Report ready · {{bookingNo}}',
    body: 'Your report for {{tests}} is ready. Open the app to view or download it.',
  },
  refund_processed: {
    title: 'Refund processed · {{bookingNo}}',
    body: 'We have refunded ₹{{amount}} for booking {{bookingNo}}. It can take 5–7 working days to reach your account.',
  },
};

/** Fills {{placeholders}}; an unknown or empty one becomes "" and leftover spaces are tidied. */
export function renderTemplate(template: string, vars: TemplateVariables) {
  return template
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => vars[key as keyof TemplateVariables] ?? '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\(\s*\)/g, '')
    .trim();
}
