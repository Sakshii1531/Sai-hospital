import { formatHospitalDate } from '../../core/time/hospital-time.js';
import { inboxService } from '../inbox/index.js';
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
  '_id' | 'bookingNo' | 'patientId' | 'patientDetails' | 'date' | 'slotStart' | 'slotEnd' | 'items' | 'address'
>;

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

/** Messages never fail the action that caused them (the inbox records delivery problems). */
export const notifyPatient = (b: BookingLike, event: NotificationEvent, extra: TemplateVariables = {}) =>
  send(idOf(b.patientId), b, event, extra, `/my-home-collections/${b._id.toString()}`).catch(() => undefined);
