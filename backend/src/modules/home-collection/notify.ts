import { formatHospitalDate } from '../../core/time/hospital-time.js';
import { inboxService, notifyStaff } from '../inbox/index.js';
import { settingsService } from '../settings/index.js';
import type { HomeCollectionBooking } from './booking.model.js';
import type { NotificationEvent } from './settings.model.js';
import { homeCollectionSettingsService } from './settings.service.js';
import { renderTemplate, DEFAULT_TEMPLATES, type TemplateVariables } from './templates.js';

export const formatSlot = (start: string, end: string) => {
  const fmt = (t: string) => {
    const [h = 0, m = 0] = t.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  };
  return `${fmt(start)} – ${fmt(end)}`;
};

export const addressLine = (a: HomeCollectionBooking['address']) =>
  [a.houseNo, a.street, a.locality, a.landmark && `near ${a.landmark}`, `${a.city} ${a.pincode}`]
    .filter(Boolean)
    .join(', ');

type BookingLike = Pick<
  HomeCollectionBooking,
  | '_id'
  | 'bookingNo'
  | 'patientId'
  | 'patientDetails'
  | 'date'
  | 'slotStart'
  | 'slotEnd'
  | 'items'
  | 'address'
> &
  Partial<Pick<HomeCollectionBooking, 'branchId'>>;

const idOf = (ref: unknown) =>
  typeof ref === 'object' && ref !== null && '_id' in ref ? String(ref._id) : String(ref);

/** The variables every message about a booking can use. */
async function variables(b: BookingLike, extra: TemplateVariables): Promise<TemplateVariables> {
  return {
    patientName: b.patientDetails.name.split(' ')[0],
    bookingNo: b.bookingNo,
    date: formatHospitalDate(new Date(`${b.date}T06:30:00Z`)),
    slot: formatSlot(b.slotStart, b.slotEnd),
    tests: b.items.map((i) => i.name).join(', '),
    address: addressLine(b.address),
    hospitalName: await settingsService.hospitalName().catch(() => ''),
    ...extra,
  };
}

async function send(
  userId: string,
  b: BookingLike,
  event: NotificationEvent,
  extra: TemplateVariables,
  link: string,
) {
  const settings = await homeCollectionSettingsService.get();
  const template = settings.templates.find((t) => t.event === event) ?? DEFAULT_TEMPLATES[event];
  const vars = await variables(b, extra);
  await inboxService.notify({
    userId,
    event: `home_collection.${event}`,
    title: renderTemplate(template.title, vars),
    body: renderTemplate(template.body, vars),
    link,
    refId: b._id.toString(),
    channels: settings.channels,
  });
}

/**
 * Home collection staff: a booking is confirmed (paid, or pay at collection) and waits for their
 * approval, or the patient cancelled one.
 */
export async function notifyStaffOf(b: BookingLike, what: 'to_approve' | 'cancelled' | 'slot_lost') {
  const when = `${formatHospitalDate(new Date(`${b.date}T06:30:00Z`))}, ${formatSlot(b.slotStart, b.slotEnd)}`;
  const tests = b.items.map((i) => i.name).join(', ');
  await notifyStaff({
    permissions: ['home_collection.manage'],
    ...(b.branchId && { branchId: b.branchId }),
    event: `staff.home_collection_${what}`,
    title: {
      to_approve: 'New home collection to approve',
      cancelled: 'Home collection cancelled by patient',
      slot_lost: 'Late payment: home collection slot is full',
    }[what],
    body: {
      to_approve: `${b.bookingNo}: ${b.patientDetails.name}, ${when} at ${b.address.locality}. Tests: ${tests}. Approve it and assign a technician.`,
      cancelled: `${b.bookingNo}: ${b.patientDetails.name} cancelled the collection of ${when}.`,
      slot_lost: `${b.bookingNo}: ${b.patientDetails.name} paid after the hold ran out and ${when} is now full. It is paid and needs a new time (or a full refund if they cancel). Call the patient.`,
    }[what],
    link: '/admin/home-collections',
    refId: b._id.toString(),
  });
}

/** Messages never fail the action that caused them (the inbox records delivery problems). */
export const notifyPatient = async (
  b: BookingLike,
  event: NotificationEvent,
  extra: TemplateVariables = {},
) => {
  await send(idOf(b.patientId), b, event, extra, `/my-home-collections/${b._id.toString()}`).catch(
    () => undefined,
  );
  // Every confirmation (new, paid late, paid at collection) waits for staff to approve it.
  if (event === 'booking_confirmed') await notifyStaffOf(b, 'to_approve');
};
