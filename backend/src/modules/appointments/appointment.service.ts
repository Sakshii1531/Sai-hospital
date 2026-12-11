import type { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { formatHospitalDate } from '../../core/time/hospital-time.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import {
  fromMinutes,
  hospitalDateTime,
  hospitalTimeOf,
  hospitalToday,
  hospitalWeekday,
  toMinutes,
} from '../../core/time/hospital-time.js';
import { doctorService } from '../doctors/index.js';
import { familyService, toForMemberDto } from '../family/index.js';
import {
  discountFor,
  findBenefit,
  hasBenefit,
  membershipService,
  type Membership,
} from '../memberships/index.js';
import { registerPayable } from '../payments/index.js';
import { userService } from '../users/index.js';
import type { Appointment, AppointmentStatus } from './appointment.model.js';
import { nextToCall, nowServing, queueStatus } from './appointment.queue.js';
import { appointmentRepository } from './appointment.repository.js';
import type {
  AppointmentDto,
  AvailabilityDto,
  AvailabilityQuery,
  BookAppointmentInput,
  ListAppointmentsQuery,
  MyAppointmentsQuery,
  QueueBoardDto,
  QueueBoardQuery,
  QueueStatusDto,
  RescheduleAppointmentInput,
  UpdateAppointmentStatusInput,
} from './appointment.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };

/** Furthest ahead a patient can book. */
const MAX_DAYS_AHEAD = 60;

/** How many times a patient may move a visit themselves; after that, the front desk can. */
export const MAX_PATIENT_RESCHEDULES = 2;

/** Whether the patient can still move this visit themselves (booked, not started, under the limit). */
const patientCanReschedule = (a: Appointment, now = new Date()) =>
  a.status === 'booked' && a.startsAt > now && (a.rescheduleCount ?? 0) < MAX_PATIENT_RESCHEDULES;

/** Which status changes the front desk may make. no_show -> booked undoes a no-show. */
const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  booked: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  no_show: ['booked'],
};

/** Timing rules on top of TRANSITIONS: why a change isn't allowed yet (or any more). */
function timingProblem(a: Appointment, status: AppointmentStatus, now = new Date()) {
  const today = hospitalToday(now);
  const when = `${hospitalTimeOf(a.startsAt)}, ${formatHospitalDate(a.startsAt)}`;
  if (status === 'no_show' && a.startsAt > now)
    return `A no-show can only be marked after the appointment time (${when})`;
  if (status === 'checked_in' && a.date > today)
    return `Patients can be checked in on the appointment day (${formatHospitalDate(a.startsAt)})`;
  if (status === 'booked' && a.date < today) return 'A no-show can only be undone on the appointment day';
  return undefined;
}

export function toAppointmentDto(a: Appointment): AppointmentDto {
  const patient = a.patientId as Ref;
  const startsAt = a.startsAt.toISOString();
  return {
    id: a._id.toString(),
    patient:
      'name' in patient
        ? { id: patient._id.toString(), name: patient.name, email: patient.email ?? '', ...(patient.phone && { phone: patient.phone }) }
        : { id: patient.toString(), name: '', email: '' },
    ...(a.forPerson && { forMember: toForMemberDto(a.forPerson) }),
    doctor: toRef(a.doctorId as Ref),
    branch: toRef(a.branchId as Ref),
    department: toRef(a.departmentId as Ref),
    date: a.date,
    time: hospitalTimeOf(a.startsAt),
    startsAt,
    endsAt: a.endsAt.toISOString(),
    token: a.token,
    baseFee: a.baseFee ?? a.fee,
    discount: a.discount ?? 0,
    fee: a.fee,
    freeConsultation: a.usedFreeConsultation ?? false,
    priority: a.priority ?? false,
    paymentStatus: a.paymentStatus,
    status: a.status,
    ...(a.notes && { notes: a.notes }),
    ...(a.cancelReason && { cancelReason: a.cancelReason }),
    rescheduleCount: a.rescheduleCount ?? 0,
    canReschedule: patientCanReschedule(a),
    ...(a.originalStartsAt && { originalStartsAt: a.originalStartsAt.toISOString() }),
    ...(a.calledAt && { calledAt: a.calledAt.toISOString() }),
    bookedBy: a.bookedBy,
    createdAt: a.createdAt.toISOString(),
  };
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

async function computeSlots(doctorId: string, date: string, now = new Date()) {
  const doctor = await doctorService.getBookable(doctorId);
  const weekday = hospitalWeekday(date);
  const taken = await appointmentRepository.takenSlots(doctorId, date);

  const slots = doctor.schedule
    .filter((w) => w.day === weekday)
    .flatMap((w) => {
      const times: string[] = [];
      for (let m = toMinutes(w.start); m + doctor.slotMinutes <= toMinutes(w.end); m += doctor.slotMinutes) {
        times.push(fromMinutes(m));
      }
      return times;
    })
    .sort()
    .map((time) => {
      const startsAt = hospitalDateTime(date, time);
      return {
        time,
        startsAt: startsAt.toISOString(),
        available: startsAt > now && !taken.has(startsAt.getTime()),
      };
    });

  return { doctor, slots };
}

/**
 * Consultation price after the patient's membership: a free consultation if any are left,
 * otherwise the plan's consultation discount (percent or flat).
 */
async function priceFor(baseFee: number, membership: Membership | null) {
  if (!membership) return { baseFee, discount: 0, fee: baseFee, usedFreeConsultation: false };
  if (baseFee > 0 && (await membershipService.useFreeConsultation(membership._id))) {
    return { baseFee, discount: baseFee, fee: 0, usedFreeConsultation: true, membershipId: membership._id };
  }
  const discount = discountFor(baseFee, findBenefit(membership.benefits, 'consultation_discount'));
  return {
    baseFee,
    discount,
    fee: baseFee - discount,
    usedFreeConsultation: false,
    ...(discount > 0 && { membershipId: membership._id }),
  };
}

function checkBookingWindow(date: string) {
  const ahead = daysBetween(hospitalToday(), date);
  if (ahead < 0 || ahead > MAX_DAYS_AHEAD) {
    throw AppError.badRequest(`Pick a date between today and ${MAX_DAYS_AHEAD} days ahead`);
  }
}

registerPayable('appointment', {
  async describe(id) {
    const a = await appointmentRepository.findById(id);
    if (!a) return null;
    const dto = toAppointmentDto(a);
    const reason =
      a.paymentStatus !== 'unpaid'
        ? `This appointment is ${a.paymentStatus === 'paid' ? 'already paid' : 'not payable'}`
        : a.status === 'cancelled' || a.status === 'no_show'
          ? 'This appointment was cancelled'
          : undefined;
    return {
      patientId: dto.patient.id,
      branchId: dto.branch.id,
      amount: a.fee,
      description: `Consultation · ${dto.doctor.name} · ${formatHospitalDate(a.startsAt)}${a.forPerson ? ` · for ${a.forPerson.name}` : ''}`,
      settled: a.paymentStatus === 'paid',
      ...(reason && { notPayableReason: reason }),
    };
  },
  async markPaid(id) {
    await appointmentRepository.markPaid(id);
  },
  async invoice(id) {
    const a = await appointmentRepository.findById(id);
    if (!a) return null;
    const dto = toAppointmentDto(a);
    return {
      billTo: { name: a.forPerson?.name ?? dto.patient.name, ...(dto.patient.phone && { phone: dto.patient.phone }) },
      facts: [['Visit', `${formatHospitalDate(a.startsAt)}, ${hospitalTimeOf(a.startsAt)} · token ${a.token}`]],
      items: [
        {
          description: `Consultation · ${dto.doctor.name}`,
          detail: dto.department.name,
          amount: a.baseFee,
        },
      ],
      adjustments: a.discount
        ? [{ label: a.usedFreeConsultation ? 'Free consultation (membership)' : 'Membership discount', amount: -a.discount }]
        : [],
    };
  },
});

export const appointmentService = {
  async availability({ doctorId, date }: AvailabilityQuery): Promise<AvailabilityDto> {
    checkBookingWindow(date);
    const { doctor, slots } = await computeSlots(doctorId, date);
    return { doctorId, date, slotMinutes: doctor.slotMinutes, fee: doctor.consultationFee, slots };
  },

  async book(input: BookAppointmentInput, actor: AuthUser) {
    const isAdmin = actor.role === 'admin';
    if (isAdmin && !input.patientId)
      throw AppError.badRequest('patientId is required when booking for a patient');
    const patientId = isAdmin ? input.patientId! : actor.id;
    if (isAdmin) {
      const patient = await userService.getById(patientId);
      if (patient.role !== 'patient' || !patient.isActive)
        throw AppError.badRequest('Not an active patient account');
    }

    const { doctor, slots } = await computeSlots(input.doctorId, input.date);
    const slot = slots.find((s) => s.time === input.time);
    if (!slot) throw AppError.badRequest('The doctor does not consult at this time');
    if (!slot.available) throw AppError.conflict('This slot is no longer available, please pick another');

    const startsAt = new Date(slot.startsAt);
    const forPerson = input.familyMemberId
      ? await familyService.forPerson(patientId, input.familyMemberId)
      : undefined;
    // Membership benefits belong to the account holder: family members' visits are full price.
    const membership = forPerson ? null : await membershipService.activeFor(patientId);
    const price = await priceFor(doctor.consultationFee, membership);
    const created = await appointmentRepository
      .create({
        patientId: patientId as unknown as Types.ObjectId,
        ...(forPerson && { forPerson }),
        doctorId: doctor.id as unknown as Types.ObjectId,
        branchId: doctor.branch.id as unknown as Types.ObjectId,
        departmentId: doctor.department.id as unknown as Types.ObjectId,
        date: input.date,
        startsAt,
        endsAt: new Date(startsAt.getTime() + doctor.slotMinutes * 60_000),
        token: (await appointmentRepository.countForDoctorOnDate(doctor.id, input.date)) + 1,
        ...price,
        priority: hasBenefit(membership?.benefits, 'priority_appointments'),
        paymentStatus: price.fee === 0 ? 'waived' : 'unpaid',
        ...(input.notes && { notes: input.notes }),
        bookedBy: isAdmin ? 'admin' : 'patient',
      })
      .catch(async (err: unknown) => {
        // Lost the slot to a concurrent booking: give the free consultation back.
        if (price.usedFreeConsultation) await membershipService.releaseFreeConsultation(price.membershipId!);
        throw err;
      });
    return toAppointmentDto(created);
  },

  async listMine(patientId: string, { page, limit, scope }: MyAppointmentsQuery) {
    const now = new Date();
    const today = hospitalToday(now);
    // Today's open visits stay upcoming after their slot time (the doctor may be running late,
    // and the patient follows the live queue) until they are completed or closed.
    const filter =
      scope === 'upcoming'
        ? {
            patientId,
            status: { $in: ['booked', 'checked_in'] },
            $or: [{ startsAt: { $gte: now } }, { date: today }],
          }
        : {
            patientId,
            $or: [{ date: { $lt: today } }, { status: { $in: ['completed', 'cancelled', 'no_show'] } }],
          };
    const { items, total } = await appointmentRepository.list(
      filter,
      { page, limit },
      { startsAt: scope === 'upcoming' ? 1 : -1 },
    );
    return { items: items.map(toAppointmentDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async list({ page, limit, ...filter }: ListAppointmentsQuery) {
    const { items, total } = await appointmentRepository.list(filter, { page, limit });
    return { items: items.map(toAppointmentDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, actor: AuthUser) {
    const appointment = await appointmentRepository.findById(id);
    const patient = appointment?.patientId as Ref | undefined;
    const ownerId = patient && ('name' in patient ? patient._id.toString() : patient.toString());
    if (!appointment || (actor.role !== 'admin' && ownerId !== actor.id)) {
      throw AppError.notFound('Appointment not found');
    }
    return toAppointmentDto(appointment);
  },

  /** Patients cancel their own future bookings. */
  async cancelOwn(id: string, actor: AuthUser, reason?: string) {
    const appointment = await this.getById(id, actor);
    if (appointment.status !== 'booked')
      throw AppError.badRequest('Only booked appointments can be cancelled');
    if (new Date(appointment.startsAt) <= new Date())
      throw AppError.badRequest('This appointment has already started');
    if (appointment.paymentStatus === 'paid') {
      throw AppError.badRequest(
        'This appointment is paid: reschedule it instead, or contact the hospital to cancel',
      );
    }
    return this.applyStatus(id, 'cancelled', reason);
  },

  /**
   * Moves a booked visit to another slot with the same doctor. Fee, payment and membership
   * benefits stay as booked. Patients: their own visits, before they start, up to
   * MAX_PATIENT_RESCHEDULES times. Admins (front desk): any booked visit, any number of times.
   */
  async reschedule(id: string, { date, time }: RescheduleAppointmentInput, actor: AuthUser) {
    const isAdmin = actor.role === 'admin';
    const current = await this.getById(id, actor); // 404 unless it's the patient's own (or an admin)
    const appointment = (await appointmentRepository.findById(id))!;
    const doctorId = current.doctor.id;
    if (appointment.status !== 'booked')
      throw AppError.badRequest('Only booked appointments can be rescheduled');
    if (!isAdmin) {
      if (appointment.startsAt <= new Date())
        throw AppError.badRequest('This appointment has already started');
      if ((appointment.rescheduleCount ?? 0) >= MAX_PATIENT_RESCHEDULES) {
        throw AppError.badRequest(
          `This visit was already moved ${MAX_PATIENT_RESCHEDULES} times: please contact the hospital to change it`,
        );
      }
    }
    checkBookingWindow(date);

    const { doctor, slots } = await computeSlots(doctorId, date);
    const slot = slots.find((s) => s.time === time);
    if (!slot) throw AppError.badRequest('The doctor does not consult at this time');
    const startsAt = new Date(slot.startsAt);
    if (startsAt.getTime() === appointment.startsAt.getTime())
      throw AppError.badRequest('Pick a different time from the current one');
    if (!slot.available) throw AppError.conflict('This slot is no longer available, please pick another');

    const updated = await appointmentRepository.moveSlot(id, appointment.startsAt, {
      date,
      startsAt,
      endsAt: new Date(startsAt.getTime() + doctor.slotMinutes * 60_000),
      token:
        date === appointment.date
          ? appointment.token
          : (await appointmentRepository.countForDoctorOnDate(doctorId, date)) + 1,
      ...(!appointment.originalStartsAt && { originalStartsAt: appointment.startsAt }),
    });
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    return toAppointmentDto(updated);
  },

  /** Front desk / admin moves an appointment through its lifecycle. */
  async updateStatus(id: string, { status, reason }: UpdateAppointmentStatusInput) {
    const appointment = await appointmentRepository.findById(id);
    if (!appointment) throw AppError.notFound('Appointment not found');
    if (!TRANSITIONS[appointment.status].includes(status)) {
      throw AppError.badRequest(
        `Cannot change a ${appointment.status.replace('_', ' ')} appointment to ${status.replace('_', ' ')}`,
      );
    }
    const problem = timingProblem(appointment, status);
    if (problem) throw AppError.badRequest(problem);
    return this.applyStatus(id, status, reason);
  },

  async applyStatus(id: string, status: AppointmentStatus, reason?: string) {
    const before = await appointmentRepository.findById(id);
    if (status === 'cancelled' && before?.usedFreeConsultation && before.membershipId) {
      await membershipService.releaseFreeConsultation(before.membershipId);
    }
    const updated = await appointmentRepository.updateById(id, {
      status,
      ...(status === 'cancelled' && {
        holdsSlot: false,
        ...(reason && { cancelReason: reason }),
        ...(before?.usedFreeConsultation && { usedFreeConsultation: false }),
      }),
    });
    if (!updated) throw AppError.notFound('Appointment not found');
    return toAppointmentDto(updated);
  },

  /** Patient (own) or admin: where a visit stands in the doctor's queue right now. */
  async queueStatus(id: string, actor: AuthUser): Promise<QueueStatusDto> {
    const dto = await this.getById(id, actor); // 404 unless it's the patient's own (or an admin)
    const me = (await appointmentRepository.findById(id))!;
    const now = new Date();
    const today = hospitalToday(now);
    const isLive = me.date === today && (me.status === 'booked' || me.status === 'checked_in');
    const [day, doctor] = isLive
      ? await Promise.all([
          appointmentRepository.dayQueue(dto.doctor.id, today),
          doctorService.getById(dto.doctor.id),
        ])
      : [[], { slotMinutes: 0 }];
    return queueStatus(me, day, { slotMinutes: doctor.slotMinutes, now, today });
  },

  /** Admin (front desk): one doctor's queue for a day, with who's in and who's next. */
  async queueBoard({ doctorId, date = hospitalToday() }: QueueBoardQuery): Promise<QueueBoardDto> {
    const [doctor, day] = await Promise.all([
      doctorService.getById(doctorId),
      appointmentRepository.dayQueue(doctorId, date),
    ]);
    const count = (test: (a: Appointment) => boolean) => day.filter(test).length;
    return {
      doctor: { id: doctor.id, name: doctor.name },
      date,
      slotMinutes: doctor.slotMinutes,
      nowServingId: nowServing(day)?._id.toString() ?? null,
      nextId: nextToCall(day)?._id.toString() ?? null,
      summary: {
        waiting: count((a) => (a.status === 'booked' || a.status === 'checked_in') && !a.calledAt),
        arrived: count((a) => a.status === 'checked_in' && !a.calledAt),
        completed: count((a) => a.status === 'completed'),
        noShow: count((a) => a.status === 'no_show'),
      },
      entries: day.map(toAppointmentDto),
    };
  },

  /** Admin (front desk): calls a patient in to the doctor, today only. Checks them in if needed. */
  async callIn(id: string) {
    const appointment = await appointmentRepository.findById(id);
    if (!appointment) throw AppError.notFound('Appointment not found');
    if (appointment.status !== 'booked' && appointment.status !== 'checked_in')
      throw AppError.badRequest(`A ${appointment.status.replace('_', ' ')} appointment can't be called in`);
    if (appointment.date !== hospitalToday())
      throw AppError.badRequest('Patients can only be called in on the appointment day');
    const updated = await appointmentRepository.callIn(id);
    if (!updated) throw AppError.conflict('This appointment was changed meanwhile, please try again');
    return toAppointmentDto(updated);
  },

  /** A patient's visits still to happen (for account deletion). */
  openForPatient: (patientId: string) => appointmentRepository.openForPatient(patientId, hospitalToday()),

  statusCounts: (filter: Record<string, unknown>) => appointmentRepository.statusCounts(filter),
  doctorQueues: (date: string, branchId?: string) => appointmentRepository.doctorQueues(date, branchId),
};
