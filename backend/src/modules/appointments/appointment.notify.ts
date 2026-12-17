import {
  addHospitalDays,
  formatHospitalDate,
  hospitalTimeOf,
  hospitalToday,
} from '../../core/time/hospital-time.js';
import { inboxService, notifyStaff } from '../inbox/index.js';
import type { Appointment } from './appointment.model.js';

/**
 * Messages to the patient about their hospital (clinic) visits: in the app, by push to devices that
 * switched it on, and by email (SMS too once a provider is plugged into the inbox module). Video
 * consultations and home visits have their own (teleconsult and home-visits modules).
 */

/** Where the patient opens a visit in the app. */
export const patientLink = (id: string) => `/my-appointments/${id}`;

/** Who made a change, for the wording. `none`: tell nobody (e.g. the account is being deleted). */
export type ChangedBy = 'patient' | 'hospital' | 'none';

type Named = { _id: unknown; name: string };
const nameOf = (ref: unknown) => (ref && typeof ref === 'object' && 'name' in ref ? (ref as Named).name : '');
const idOf = (ref: unknown) =>
  ref && typeof ref === 'object' && '_id' in ref ? String((ref as Named)._id) : String(ref);

/** The visit, populated as the repository returns it (patient, doctor, branch, department). */
type A = Pick<
  Appointment,
  | '_id'
  | 'patientId'
  | 'doctorId'
  | 'branchId'
  | 'departmentId'
  | 'forPerson'
  | 'startsAt'
  | 'date'
  | 'token'
  | 'fee'
  | 'paymentStatus'
  | 'combinedBookingId'
  | 'bookedBy'
>;

const bookingNo = (a: Pick<A, '_id'>) => `APT-${a._id.toString().slice(-8).toUpperCase()}`;

const doctor = (a: A) => nameOf(a.doctorId) || 'your doctor';
const forWhom = (a: A) => (a.forPerson ? ` for ${a.forPerson.name}` : '');
const where = (a: A) => {
  const branch = nameOf(a.branchId);
  const dept = nameOf(a.departmentId);
  return [dept, branch].filter(Boolean).join(', ');
};
const when = (a: A) => `${formatHospitalDate(a.startsAt)} at ${hospitalTimeOf(a.startsAt)}`;

/** "today", "tomorrow" or the date, for reminders. */
function dayWord(a: A, now: Date) {
  const today = hospitalToday(now);
  if (a.date === today) return 'today';
  if (a.date === addHospitalDays(today, 1)) return 'tomorrow';
  return `on ${formatHospitalDate(a.startsAt)}`;
}

async function toPatient(a: A, event: string, title: string, body: string, pushBody?: string) {
  await inboxService.notify({
    userId: idOf(a.patientId),
    event: `appointment.${event}`,
    title,
    body,
    ...(pushBody && { pushBody }),
    link: patientLink(a._id.toString()),
    refId: a._id.toString(),
    channels: { email: true, sms: true },
  });
}

/** Reception and appointment staff: what patients did themselves (staff know what staff did). */
const STAFF_LINK = '/admin/appointments';
const patientName = (a: A) => a.forPerson?.name ?? (nameOf(a.patientId) || 'A patient');
async function toStaff(a: A, event: string, title: string, body: string) {
  await notifyStaff({
    permissions: ['appointments.manage', 'front_desk.use'],
    branchId: idOf(a.branchId),
    event: `staff.appointment_${event}`,
    title,
    body,
    link: STAFF_LINK,
    refId: a._id.toString(),
  });
}

export const appointmentNotify = {
  async booked(a: A) {
    if (a.bookedBy === 'patient')
      await toStaff(
        a,
        'booked',
        'New appointment booked online',
        `${patientName(a)} booked ${doctor(a)} for ${when(a)}${where(a) ? ` (${where(a)})` : ''}. Token ${a.token}, ${bookingNo(a)}.`,
      );
    const place = where(a);
    const pay =
      a.paymentStatus === 'unpaid' && a.fee > 0
        ? ` Consultation fee ₹${a.fee.toLocaleString('en-IN')} is payable at the hospital counter.`
        : '';
    await toPatient(
      a,
      'booked',
      'Appointment confirmed',
      `Your appointment${forWhom(a)} with ${doctor(a)} is confirmed for ${when(a)}${place ? ` (${place})` : ''}. Booking ID ${bookingNo(a)}, token ${a.token}. Please arrive 15 minutes early and check in at the front desk.${pay}`,
      `${doctor(a)} · ${when(a)} · token ${a.token}`,
    );
  },

  async cancelled(a: A, by: Exclude<ChangedBy, 'none'>, reason?: string) {
    const refund =
      a.paymentStatus === 'paid' || a.paymentStatus === 'refunded'
        ? ' Any refund due will show under Payments in the app.'
        : '';
    if (by === 'patient')
      await toStaff(
        a,
        'cancelled',
        'Appointment cancelled by patient',
        `${patientName(a)} cancelled their appointment with ${doctor(a)} on ${when(a)} (${bookingNo(a)}). The slot is free again.`,
      );
    await toPatient(
      a,
      'cancelled',
      'Appointment cancelled',
      by === 'patient'
        ? `Your appointment${forWhom(a)} with ${doctor(a)} on ${when(a)} (${bookingNo(a)}) has been cancelled as requested.${refund}`
        : `Your appointment${forWhom(a)} with ${doctor(a)} on ${when(a)} (${bookingNo(a)}) was cancelled by the hospital${reason ? `: ${reason}` : ''}.${refund} You can book a new time in the app.`,
    );
  },

  async rescheduled(a: A, by: Exclude<ChangedBy, 'none'>, from?: Date) {
    const was = from ? ` (was ${formatHospitalDate(from)} at ${hospitalTimeOf(from)})` : '';
    if (by === 'patient')
      await toStaff(
        a,
        'rescheduled',
        'Appointment rescheduled by patient',
        `${patientName(a)} moved their appointment with ${doctor(a)} to ${when(a)}${was}. Token ${a.token}, ${bookingNo(a)}.`,
      );
    await toPatient(
      a,
      'rescheduled',
      'Appointment rescheduled',
      `Your appointment${forWhom(a)} with ${doctor(a)} ${by === 'hospital' ? 'was moved by the hospital' : 'has been moved'} to ${when(a)}${was}. Booking ID ${bookingNo(a)}, token ${a.token}.`,
      `${doctor(a)} · now ${when(a)} · token ${a.token}`,
    );
  },

  async reminder(a: A, now = new Date()) {
    const place = where(a);
    await toPatient(
      a,
      'reminder',
      'Appointment reminder',
      `Reminder: your appointment${forWhom(a)} with ${doctor(a)} is ${dayWord(a, now)} at ${hospitalTimeOf(a.startsAt)}${place ? ` (${place})` : ''}. Token ${a.token}, booking ID ${bookingNo(a)}. Please arrive 15 minutes early. Can't make it? Reschedule or cancel from the app.`,
      `${doctor(a)} ${dayWord(a, now)} at ${hospitalTimeOf(a.startsAt)} · token ${a.token}`,
    );
  },
};
