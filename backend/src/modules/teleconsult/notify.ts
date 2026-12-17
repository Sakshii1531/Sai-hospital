import { logger } from '../../core/logger.js';
import { formatHospitalDate, hospitalTimeOf } from '../../core/time/hospital-time.js';
import { sendMail } from '../../infra/mailer.js';
import { doctorService } from '../doctors/index.js';
import { inboxService, notifyStaff } from '../inbox/index.js';
import type { Consultation } from './teleconsult.model.js';

/** Where each side opens a consultation in the app. */
export const patientLink = (id: string) => `/my-consultations/${id}`;
export const doctorLink = (id: string) => `/admin/consultations/${id}`;

const when = (c: Pick<Consultation, 'startsAt'>) =>
  `${formatHospitalDate(c.startsAt)} at ${hospitalTimeOf(c.startsAt)}`;

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

type C = Pick<Consultation, '_id' | 'patientId' | 'doctorId' | 'startsAt' | 'symptoms' | 'refund'>;

export interface Names {
  doctorName: string;
  patientName: string;
}

async function toPatient(c: C, event: string, title: string, body: string) {
  await inboxService.notify({
    userId: c.patientId.toString(),
    event: `teleconsult.${event}`,
    title,
    body,
    link: patientLink(c._id.toString()),
    refId: c._id.toString(),
    channels: { email: true, sms: true },
  });
}

/**
 * The doctor: in their admin-panel inbox (and by email) when a staff account is linked;
 * otherwise by email to the doctor's address, if any. Never throws.
 */
async function toDoctor(c: C, event: string, title: string, body: string, pushBody?: string) {
  try {
    const doctor = await doctorService.contact(c.doctorId.toString());
    if (!doctor) return;
    if (doctor.userId) {
      await inboxService.notify({
        userId: doctor.userId,
        event: `teleconsult.${event}`,
        title,
        body,
        ...(pushBody && { pushBody }),
        link: doctorLink(c._id.toString()),
        refId: c._id.toString(),
        channels: { email: true },
      });
    } else if (doctor.email) {
      await sendMail({ to: doctor.email, subject: title, text: body, html: `<p>${escapeHtml(body)}</p>` });
    }
  } catch (err) {
    logger.warn({ err, event }, 'Could not notify the doctor');
  }
}

const refundLine = (c: C) => {
  const r = c.refund;
  if (!r || r.amount <= 0) return '';
  if (r.status === 'manual') return ` ${rupees(r.amount)} will be refunded to you by the hospital.`;
  if (r.status === 'failed' || r.status === 'pending')
    return ` A refund of ${rupees(r.amount)} is being processed.`;
  return ` ${rupees(r.amount)} has been refunded to your original payment method (it may take 5–7 working days to show).`;
};

/** Staff who run video consultations (the doctor hears separately). */
async function toStaff(c: C, event: string, title: string, body: string) {
  await notifyStaff({
    permissions: ['teleconsult.manage'],
    event: `staff.teleconsult_${event}`,
    title,
    body,
    link: doctorLink(c._id.toString()),
    refId: c._id.toString(),
  });
}

export const teleconsultNotify = {
  async confirmed(c: C, n: Names) {
    await toStaff(
      c,
      'booked',
      'New video consultation',
      `${n.patientName} booked a video consultation with ${n.doctorName} for ${when(c)}.`,
    );
    await toPatient(
      c,
      'confirmed',
      'Video consultation confirmed',
      `Your video consultation with ${n.doctorName} is confirmed for ${when(c)}. At that time, open the consultation in the app and tap "Join video consultation". Keep your camera and microphone ready.`,
    );
    await toDoctor(
      c,
      'booked',
      'New video consultation',
      `${n.patientName} booked a video consultation with you for ${when(c)}. Symptoms: ${c.symptoms.slice(0, 200)}`,
      `${n.patientName} booked a video consultation with you for ${when(c)}.`,
    );
  },

  async reminder(c: C, n: Names) {
    await toPatient(
      c,
      'reminder',
      'Your video consultation starts soon',
      `Your video consultation with ${n.doctorName} starts at ${hospitalTimeOf(c.startsAt)} (${formatHospitalDate(c.startsAt)}). Open the app a few minutes early to check your camera and microphone.`,
    );
    await toDoctor(
      c,
      'reminder',
      'Video consultation starting soon',
      `Your video consultation with ${n.patientName} starts at ${hospitalTimeOf(c.startsAt)}.`,
    );
  },

  async patientWaiting(c: C, n: Names) {
    await toDoctor(
      c,
      'patient_waiting',
      `${n.patientName} is in the waiting room`,
      `${n.patientName} has joined the waiting room for the ${hospitalTimeOf(c.startsAt)} video consultation. Open it to review their details and start the call.`,
    );
  },

  async doctorUnavailable(c: C, n: Names, reason?: string) {
    await toPatient(
      c,
      'doctor_unavailable',
      'Your doctor is unavailable',
      `We're sorry: ${n.doctorName} is unable to take your video consultation of ${when(c)}${reason ? ` (${reason})` : ''}. Pick a new time free of charge, or cancel it for a full refund, from the consultation page.`,
    );
    await toDoctor(
      c,
      'doctor_unavailable',
      'Video consultation marked unavailable',
      `Your video consultation with ${n.patientName} of ${when(c)} was marked as unavailable. The patient was offered a new time or a refund.`,
    );
  },

  async missed(c: C, n: Names) {
    await toPatient(
      c,
      'missed',
      'You missed your video consultation',
      `You did not join your video consultation with ${n.doctorName} of ${when(c)}.${refundLine(c) || ' You can move it to a new time from the consultation page, or book a new one.'}`,
    );
    await toDoctor(
      c,
      'missed',
      'Patient did not join',
      `${n.patientName} did not join the video consultation of ${when(c)}. It has been closed as missed.`,
    );
  },

  async cancelled(c: C, n: Names, by: 'patient' | 'staff' | 'system') {
    await toPatient(
      c,
      'cancelled',
      'Video consultation cancelled',
      `Your video consultation with ${n.doctorName} of ${when(c)} was cancelled${by === 'staff' ? ' by the hospital' : ''}.${refundLine(c)}`,
    );
    if (by === 'patient')
      await toStaff(
        c,
        'cancelled',
        'Video consultation cancelled by patient',
        `${n.patientName} cancelled their video consultation with ${n.doctorName} of ${when(c)}.`,
      );
    await toDoctor(
      c,
      'cancelled',
      'Video consultation cancelled',
      `The video consultation with ${n.patientName} of ${when(c)} was cancelled.`,
    );
  },

  async rescheduled(c: C, n: Names) {
    await toPatient(
      c,
      'rescheduled',
      'Video consultation moved',
      `Your video consultation with ${n.doctorName} is now on ${when(c)}.`,
    );
    await toDoctor(
      c,
      'rescheduled',
      'Video consultation moved',
      `The video consultation with ${n.patientName} is now on ${when(c)}.`,
    );
  },

  async expired(c: C, n: Names) {
    await toPatient(
      c,
      'expired',
      'Time is up: pick another slot',
      `Your video consultation with ${n.doctorName} for ${when(c)} was not confirmed because the payment was not completed in time, and the slot was released. Please pick another slot to book it.`,
    );
  },

  async latePaymentRefunded(c: C, n: Names) {
    await toPatient(
      c,
      'late_payment_refunded',
      'Payment refunded',
      `Your payment for the video consultation with ${n.doctorName} (${when(c)}) arrived after the booking was released or cancelled, so it could not be confirmed.${refundLine(c)} Please book a new time.`,
    );
  },

  async completed(c: C, n: Names, hasPrescription: boolean) {
    await toPatient(
      c,
      'completed',
      'Consultation completed',
      `Your video consultation with ${n.doctorName} is complete.${hasPrescription ? ' Your prescription is ready to view and download in the app.' : ''}`,
    );
  },

  async prescription(c: C, n: Names, amended: boolean) {
    await toPatient(
      c,
      amended ? 'prescription_updated' : 'prescription_issued',
      amended ? 'Prescription updated' : 'Your prescription is ready',
      `${n.doctorName} ${amended ? 'updated' : 'issued'} the prescription for your video consultation of ${formatHospitalDate(c.startsAt)}. View or download it in the app.`,
    );
  },
};
