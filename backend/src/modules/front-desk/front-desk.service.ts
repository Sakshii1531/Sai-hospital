import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import { displayMobile } from '../../core/mobile.js';
import { hospitalToday, hospitalWeekday } from '../../core/time/hospital-time.js';
import { appointmentService, type Appointment, type AppointmentDto } from '../appointments/index.js';
import { branchService } from '../branches/index.js';
import { doctorService } from '../doctors/index.js';
import { familyService } from '../family/index.js';
import { paymentService } from '../payments/index.js';
import { userService } from '../users/index.js';
import type {
  DeskDoctorDto,
  DeskPatientDto,
  DeskPaymentInput,
  DeskQuoteQuery,
  DeskTodayDto,
  DeskVisitDto,
  WalkInInput,
} from './front-desk.validators.js';

const STATE: Record<Exclude<Appointment['status'], 'checked_in'>, DeskVisitDto['state']> = {
  pending_payment: 'expected',
  booked: 'expected',
  completed: 'done',
  no_show: 'missed',
  cancelled: 'cancelled',
};
const PAYMENT = { unpaid: 'unpaid', paid: 'paid', waived: 'nothing_to_pay', refunded: 'refunded' } as const;

function toDeskVisit(a: AppointmentDto): DeskVisitDto {
  const today = hospitalToday();
  const state = a.status === 'checked_in' ? (a.calledAt ? 'with_doctor' : 'waiting') : STATE[a.status];
  return {
    id: a.id,
    bookingNo: a.bookingNo,
    name: a.forMember?.name ?? a.patient.name,
    ...(a.patient.phone && { phone: a.patient.phone }),
    ...(a.forMember && { bookedUnder: a.patient.name }),
    doctor: a.doctor,
    department: a.department,
    date: a.date,
    time: a.time,
    startsAt: a.startsAt,
    token: a.token,
    priority: a.priority,
    state,
    fee: a.fee,
    payment: PAYMENT[a.paymentStatus],
    ...(a.status === 'booked' && a.date < today && a.checkInUntil && { validUntil: a.checkInUntil }),
    canCheckIn:
      a.status === 'booked' && a.date <= today && (a.date === today || (a.checkInUntil ?? '') >= today),
    canUndoCheckIn: state === 'waiting' && !a.missedSlotAt,
  };
}

const digits = (value: string) => value.replace(/\D/g, '');

/** Name, phone (4 digits or more) or booking ID. */
export function matches(
  v: Pick<DeskVisitDto, 'name' | 'bookedUnder' | 'phone' | 'bookingNo'>,
  search: string,
) {
  const q = search.trim().toLowerCase();
  if ([v.name, v.bookedUnder].some((name) => name?.toLowerCase().includes(q))) return true;
  const code = q.replace(/[^a-z0-9]/g, '').replace(/^apt/, '');
  if (code.length >= 4 && v.bookingNo.toLowerCase().replace(/^apt-/, '').includes(code)) return true;
  if (!/^[+\d\s()-]+$/.test(q)) return false;
  // "+91 98765…", "098765…" and "98765…" are the same number.
  const number = digits(q).replace(/^(?:91|0)(?=\d{10}$)/, '');
  return number.length >= 4 && digits(v.phone ?? '').includes(number);
}

/** A hospital visit of this branch; anything else doesn't exist for the desk. */
async function visitAt(branchId: string, id: string) {
  const a = await appointmentService.getRecord(id);
  const dto = appointmentService.toDto(a);
  if (dto.mode === 'video' || dto.branch.id !== branchId) throw AppError.notFound('Appointment not found');
  return dto;
}

async function doctorAt(branchId: string, doctorId: string) {
  const doctor = await doctorService.getBookable(doctorId);
  if (doctor.branch.id !== branchId) throw AppError.notFound('Doctor not found');
  return doctor;
}

/** Adds a family member, or finds the one already there: the form may be sent again after an error. */
async function familyMember(ownerId: string, input: NonNullable<WalkInInput['newFamilyMember']>) {
  const same = (await familyService.listMine(ownerId)).find(
    (m) => m.relation === input.relation && m.name.toLowerCase() === input.name.toLowerCase(),
  );
  return (same ?? (await familyService.create(ownerId, input))).id;
}

export const frontDeskService = {
  /**
   * The branch an account works at. Read from the account on every request, not from the session:
   * moving someone to another branch, or disabling them, takes effect at once.
   */
  async branchFor(actor: AuthUser, requested?: string) {
    const account = await userService.getById(actor.id);
    if (!account.isActive) throw AppError.forbidden('This account is disabled');
    // Whoever manages the appointments of every branch may stand in at any of them.
    const anyBranch = hasPermissions(actor, ['appointments.manage']);
    const id = (anyBranch && requested) || account.branchId;
    if (!id)
      throw AppError.forbidden(
        anyBranch
          ? 'Choose a branch'
          : 'Your account has no branch yet. Ask an administrator to set it in Staff accounts.',
      );
    const branch = await branchService.getById(id);
    return { id: branch.id, name: branch.name };
  },

  async today(branch: { id: string; name: string }, search?: string): Promise<DeskTodayDto> {
    const day = (await appointmentService.deskDay(branch.id)).map(toDeskVisit);
    const date = hospitalToday();
    const ofToday = day.filter((v) => v.date === date);
    const count = (test: (v: DeskVisitDto) => boolean) => ofToday.filter(test).length;
    const open = (v: DeskVisitDto) => v.state !== 'cancelled' && v.state !== 'missed';
    return {
      branch,
      date,
      summary: {
        total: count((v) => v.state !== 'cancelled'),
        expected: count((v) => v.state === 'expected'),
        waiting: count((v) => v.state === 'waiting'),
        withDoctor: count((v) => v.state === 'with_doctor'),
        done: count((v) => v.state === 'done'),
        unpaid: count((v) => open(v) && v.payment === 'unpaid'),
      },
      // Earlier bookings that are still valid show up when looked for, not in the day's list.
      visits: search ? day.filter((v) => matches(v, search)) : ofToday,
    };
  },

  async doctors(branchId: string): Promise<DeskDoctorDto[]> {
    const date = hospitalToday();
    const working = await doctorService.workingOn(hospitalWeekday(date), branchId);
    return Promise.all(
      working.map(async ({ id, name, department }) => {
        const [day, board] = await Promise.all([
          appointmentService.availability({ doctorId: id, date }),
          appointmentService.queueBoard({ doctorId: id, date }),
        ]);
        return {
          id,
          name,
          department,
          fee: day.fee,
          waiting: board.summary.arrived,
          nowServing: board.entries.find((e) => e.id === board.nowServingId)?.token ?? null,
          freeTimes: day.slots.filter((s) => s.available).map((s) => s.time),
        };
      }),
    );
  },

  async patient(mobile: string): Promise<DeskPatientDto> {
    const found = await userService.lookupPatientByMobile(mobile);
    if (!found) return { patient: null };
    const family = await familyService.listMine(found.id);
    return {
      patient: {
        id: found.id,
        name: found.name,
        family: family.map(({ id, name, relation }) => ({ id, name, relation })),
      },
    };
  },

  async quote(branchId: string, { doctorId, patientId, familyMemberId }: DeskQuoteQuery, actor: AuthUser) {
    const doctor = await doctorAt(branchId, doctorId);
    // Someone new has no membership and no earlier visit: the doctor's fee.
    if (!patientId) return { baseFee: doctor.consultationFee, fee: doctor.consultationFee };
    const { baseFee, fee } = await appointmentService.quote(
      { doctorId, date: hospitalToday(), patientId, familyMemberId },
      actor,
    );
    return { baseFee, fee };
  },

  /** Someone at the desk without a booking: booked for today, checked in, and paid if they paid. */
  async walkIn(branchId: string, input: WalkInInput, actor: AuthUser): Promise<DeskVisitDto> {
    await doctorAt(branchId, input.doctorId);
    let patient = await userService.lookupPatientByMobile(input.mobile);
    if (patient && !patient.isActive) throw AppError.badRequest('This patient account is disabled');
    if (!patient) {
      if (!input.name)
        throw AppError.badRequest('This mobile number is new', [{ path: 'name', message: 'Enter the name' }]);
      patient = await userService.create({
        name: input.name,
        mobile: input.mobile,
        phone: displayMobile(input.mobile),
        role: 'patient',
      });
    }
    const familyMemberId =
      input.familyMemberId ??
      (input.newFamilyMember && (await familyMember(patient.id, input.newFamilyMember)));

    const booked = await appointmentService.bookWalkIn({
      patientId: patient.id,
      familyMemberId,
      doctorId: input.doctorId,
      time: input.time,
    });
    await appointmentService.updateStatus(booked.id, { status: 'checked_in' });
    if (input.paymentMethod && booked.paymentStatus === 'unpaid')
      await paymentService.recordCounter(
        { purpose: 'appointment', referenceId: booked.id, method: input.paymentMethod },
        actor,
      );
    return toDeskVisit(await visitAt(branchId, booked.id));
  },

  async checkIn(branchId: string, id: string) {
    await visitAt(branchId, id);
    return toDeskVisit(await appointmentService.updateStatus(id, { status: 'checked_in' }));
  },

  async undoCheckIn(branchId: string, id: string) {
    await visitAt(branchId, id);
    return toDeskVisit(await appointmentService.undoCheckIn(id));
  },

  async pay(branchId: string, id: string, { method }: DeskPaymentInput, actor: AuthUser) {
    await visitAt(branchId, id);
    await paymentService.recordCounter({ purpose: 'appointment', referenceId: id, method }, actor);
    return toDeskVisit(await visitAt(branchId, id));
  },

  async invoice(branchId: string, id: string, actor: AuthUser) {
    await visitAt(branchId, id);
    return paymentService.invoiceFor({ purpose: 'appointment', referenceId: id }, actor);
  },
};
