import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { addHospitalDays, hospitalDateTime, hospitalToday } from '../../src/core/time/hospital-time.js';
import { appointmentService } from '../../src/modules/appointments/index.js';
import { AppointmentModel } from '../../src/modules/appointments/appointment.model.js';
import { hashPassword } from '../../src/modules/auth/password.js';
import { inboxService } from '../../src/modules/inbox/index.js';
import { UserModel } from '../../src/modules/users/user.model.js';
import { newMobile, signIn } from '../helpers/auth.js';
import { useTestDatabase } from '../helpers/db.js';
import { payInApp } from '../helpers/pay.js';

vi.mock('../../src/modules/notifications/index.js', () => ({
  notificationService: { sendWelcomeEmail: vi.fn() },
}));

useTestDatabase();
const app = createApp();
type Who = { token: string; id: string };
type Method = 'get' | 'post' | 'patch';

const saved = { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET };

/**
 * Hospital (clinic) visits tell the patient when they are booked, cancelled or moved, and remind
 * them the day before, the way video consultations, home visits, lab orders and memberships do.
 */
describe('hospital appointment notifications', () => {
  let admin: Who;
  let patient: Who;
  let doctorId: string;

  const call = (who: Who, method: Method, path: string, body?: object) => {
    const agent = request(app);
    const req = agent[method](`/api/v1${path}`).set({ Authorization: `Bearer ${who.token}` });
    return body ? req.send(body) : req;
  };
  const login = async (email: string): Promise<Who> => {
    const res = await signIn(app, email);
    return { token: res.body.data.accessToken, id: res.body.data.user.id };
  };
  const make = async (path: string, body: object) =>
    (await call(admin, 'post', path, body).expect(201)).body.data.id as string;
  const events = async (id: string) => (await inboxService.forRecord(id)).map((m) => m.event);
  const messages = (id: string) => inboxService.forRecord(id);

  const tomorrow = addHospitalDays(hospitalToday(), 1);
  const bookInApp = async (time: string, date = tomorrow) =>
    (await call(patient, 'post', '/appointments', { doctorId, date, time }).expect(201)).body.data as {
      id: string;
      status: string;
    };
  const bookAtDesk = async (time: string, date = tomorrow) =>
    (await call(admin, 'post', '/appointments', { doctorId, date, time, patientId: patient.id }).expect(201))
      .body.data as { id: string; status: string; bookingNo: string };

  beforeEach(async () => {
    env.RAZORPAY_KEY_ID = undefined;
    env.RAZORPAY_KEY_SECRET = undefined;
    const passwordHash = await hashPassword('password123');
    await UserModel.create({ name: 'Root Admin', email: 'root@example.com', role: 'admin', passwordHash });
    admin = await login('root@example.com');
    const mobile = newMobile();
    await UserModel.create({
      name: 'Asha Rao',
      email: 'asha@example.com',
      role: 'patient',
      mobile,
      phone: mobile,
    });
    patient = await login('asha@example.com');

    const branchId = await make('/branches', {
      name: 'Main',
      code: 'MAIN',
      address: '12 MG Road',
      city: 'Pune',
      phone: '+91 20 1234 5678',
    });
    const departmentId = await make('/departments', { name: 'General Medicine' });
    doctorId = await make('/doctors', {
      name: 'Dr. Rohan Mehta',
      branchId,
      departmentId,
      qualification: 'MBBS',
      experienceYears: 5,
      consultationFee: 700,
      slotMinutes: 20,
      schedule: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '23:40' })),
    });
  });

  afterEach(() => {
    env.RAZORPAY_KEY_ID = saved.id;
    env.RAZORPAY_KEY_SECRET = saved.secret;
  });

  it('confirms an app booking once it is paid, and only once', async () => {
    const booked = await bookInApp('10:00');
    expect(booked.status).toBe('pending_payment');
    expect(await events(booked.id)).toEqual([]);

    await payInApp(app, patient.token, 'appointment', booked.id);
    // A repeated gateway confirmation must not send it again.
    await appointmentService.announceBooked(booked.id);

    const message = (await messages(booked.id)).find((m) => m.event === 'appointment.booked');
    // The patient's confirmation, and an alert to the staff (booked in the app, so news to them).
    expect((await events(booked.id)).sort()).toEqual(['appointment.booked', 'staff.appointment_booked']);
    const alert = (await messages(booked.id)).find((m) => m.event === 'staff.appointment_booked');
    expect(alert).toMatchObject({ title: 'New appointment booked online', link: '/admin/appointments' });
    expect(alert!.body).toContain('Dr. Rohan Mehta');
    expect(message).toMatchObject({ title: 'Appointment confirmed', link: `/my-appointments/${booked.id}` });
    expect(message!.body).toContain('Dr. Rohan Mehta');
    expect(message!.body).toContain('token 1');
    expect(message!.deliveries.map((d) => d.channel)).toEqual(
      expect.arrayContaining(['in_app', 'email', 'sms']),
    );
  });

  it('confirms a booking made by the hospital at once, with the fee payable at the counter', async () => {
    const booked = await bookAtDesk('11:00');
    expect(booked.status).toBe('booked');
    const [message] = await messages(booked.id);
    expect(message?.event).toBe('appointment.booked');
    expect(message!.body).toContain(booked.bookingNo);
    expect(message!.body).toContain('payable at the hospital counter');
  });

  it('says nothing when a payment hold is cancelled before it was ever confirmed', async () => {
    const booked = await bookInApp('10:20');
    await call(patient, 'post', `/appointments/${booked.id}/cancel`, {}).expect(200);
    expect(await events(booked.id)).toEqual([]);
  });

  it('tells the patient when the hospital cancels, with the reason', async () => {
    const booked = await bookAtDesk('12:00');
    await call(admin, 'patch', `/appointments/${booked.id}/status`, {
      status: 'cancelled',
      reason: 'Doctor on leave',
    }).expect(200);
    const cancelled = (await messages(booked.id)).find((m) => m.event === 'appointment.cancelled');
    expect(cancelled?.body).toContain('cancelled by the hospital: Doctor on leave');
  });

  it('confirms a cancellation the patient asked for', async () => {
    const booked = await bookAtDesk('12:20');
    await call(patient, 'post', `/appointments/${booked.id}/cancel`, {}).expect(200);
    const cancelled = (await messages(booked.id)).find((m) => m.event === 'appointment.cancelled');
    expect(cancelled?.body).toContain('cancelled as requested');
  });

  it('tells the patient the new time when a visit moves, and reminds them afresh for it', async () => {
    const booked = await bookAtDesk('13:00');
    await AppointmentModel.updateOne({ _id: booked.id }, { reminderSentAt: new Date() });
    const later = addHospitalDays(tomorrow, 1);
    await call(patient, 'post', `/appointments/${booked.id}/reschedule`, {
      date: later,
      time: '15:00',
    }).expect(200);
    const moved = (await messages(booked.id)).find((m) => m.event === 'appointment.rescheduled');
    expect(moved?.body).toContain('has been moved to');
    expect(moved?.body).toContain('15:00');
    expect((await AppointmentModel.findById(booked.id).lean())?.reminderSentAt).toBeUndefined();

    await call(admin, 'post', `/appointments/${booked.id}/reschedule`, { date: later, time: '16:00' }).expect(
      200,
    );
    const byHospital = (await messages(booked.id)).filter((m) => m.event === 'appointment.rescheduled');
    expect(byHospital.at(-1)?.body).toContain('was moved by the hospital');
  });

  it('reminds once the day before, in the daytime, and not visits booked at the last minute', async () => {
    const soon = await bookAtDesk('10:00');
    const lastMinute = await bookAtDesk('10:40');
    // Booked an hour before its time: the confirmation is enough.
    const startsAt = (await AppointmentModel.findById(lastMinute.id).lean())!.startsAt;
    await AppointmentModel.collection.updateOne(
      { _id: new Types.ObjectId(lastMinute.id) },
      { $set: { createdAt: new Date(startsAt.getTime() - 60 * 60_000) } },
    );

    // At night, nothing goes out.
    const night = hospitalDateTime(hospitalToday(), '23:30');
    expect((await appointmentService.sweep(night)).reminded).toBe(0);

    const morning = hospitalDateTime(tomorrow, '08:30');
    expect((await appointmentService.sweep(morning)).reminded).toBe(1);
    expect((await appointmentService.sweep(morning)).reminded).toBe(0);

    const reminder = (await messages(soon.id)).find((m) => m.event === 'appointment.reminder');
    expect(reminder?.body).toContain('today at 10:00');
    expect(await events(lastMinute.id)).not.toContain('appointment.reminder');
  });
});
