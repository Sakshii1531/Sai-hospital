import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import { displayMobile } from '../../core/mobile.js';
import { hospitalToday, hospitalWeekday } from '../../core/time/hospital-time.js';
import { appointmentService } from '../appointments/index.js';
import { branchService } from '../branches/index.js';
import { doctorService } from '../doctors/index.js';
import { familyService } from '../family/index.js';
import { labOrderService } from '../lab-orders/index.js';
import { billService, paymentService, refundLabel } from '../payments/index.js';
import { userService } from '../users/index.js';
import { arrivalsAt, findArrival, matches, onTodaysList, toArrivalDtos, type Arrival } from './arrivals.js';
import type {
  DeskArrivalDetailsDto,
  DeskBranchDto,
  DeskArrivalDto,
  DeskDoctorDto,
  DeskPaidDto,
  DeskPart,
  DeskPartsInput,
  DeskPatientDto,
  DeskPaymentInput,
  DeskQuoteQuery,
  DeskTodayDto,
  WalkInInput,
} from './front-desk.validators.js';

/** By the doctor's time; those only for the lab by their number, or first thing on their day. */
const byTime = (x: DeskArrivalDto, y: DeskArrivalDto) =>
  (x.visit?.startsAt ?? x.lab!.date).localeCompare(y.visit?.startsAt ?? y.lab!.date) ||
  (x.lab?.ticketNo ?? 0) - (y.lab?.ticketNo ?? 0);

const arrivalDto = async (arrival: Arrival) => (await toArrivalDtos([arrival]))[0]!;
const at = async (branchId: string, id: string) => arrivalDto(await findArrival(branchId, id));

/** How an item was paid, for the details. */
async function paidFor(purpose: 'appointment' | 'lab_order', id: string): Promise<DeskPaidDto | undefined> {
  const payment = await paymentService.settledFor(purpose, id);
  if (!payment) return undefined;
  return {
    method: payment.method,
    at: payment.paidAt ?? payment.createdAt,
    invoiceNo: payment.receiptNo,
    ...(payment.recordedBy && { takenBy: payment.recordedBy.name }),
    together: payment.purpose === 'combined',
  };
}

/** Puts a patient in their doctor's queue. A second click, or a second desk, changes nothing. */
async function checkInVisit(id: string) {
  try {
    await appointmentService.updateStatus(id, { status: 'checked_in' });
  } catch (err) {
    if (!(err instanceof AppError) || (await appointmentService.getRecord(id)).status !== 'checked_in')
      throw err;
  }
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

  /**
   * The branches whose desk an account may work, each with today's bookings: every active branch
   * for whoever may stand in at any of them, otherwise only the account's own.
   */
  async branches(actor: AuthUser): Promise<DeskBranchDto[]> {
    const all = hasPermissions(actor, ['appointments.manage'])
      ? (await branchService.list({ page: 1, limit: 100, isActive: true })).items.map((b) => ({
          id: b.id,
          name: b.name,
        }))
      : [await this.branchFor(actor)];
    return Promise.all(
      all.map(async (branch) => ({ ...branch, today: (await this.today(branch)).summary.total })),
    );
  },

  async today(branch: { id: string; name: string }, search?: string): Promise<DeskTodayDto> {
    const arrivals = await toArrivalDtos(await arrivalsAt(branch.id, { searching: Boolean(search) }));
    const date = hospitalToday();
    const listed = arrivals.filter((a) => onTodaysList(a, date));
    const count = (test: (a: DeskArrivalDto) => boolean) => listed.filter(test).length;
    return {
      branch,
      date,
      summary: {
        total: count((a) => a.state !== 'cancelled'),
        expected: count((a) => a.state === 'expected'),
        waiting: count((a) => a.visit?.state === 'waiting'),
        atLab: count((a) => a.lab?.state === 'waiting'),
        withDoctor: count((a) => a.visit?.state === 'with_doctor'),
        done: count((a) => a.state === 'done'),
        unpaid: count((a) => a.due > 0),
      },
      // Bookings of other days show up when looked for, not in the day's list.
      arrivals: (search ? arrivals.filter((a) => matches(a, search)) : listed).sort(byTime),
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
  async walkIn(branchId: string, input: WalkInInput, actor: AuthUser): Promise<DeskArrivalDto> {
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
    return at(branchId, booked.id);
  },

  /** Everything the reception may know about one arrival. Fields are picked one by one, on purpose. */
  async details(branchId: string, id: string): Promise<DeskArrivalDetailsDto> {
    const arrival = await findArrival(branchId, id);
    const dto = await arrivalDto(arrival);
    const a = arrival.visit && appointmentService.toDto(arrival.visit);
    const o = arrival.order && labOrderService.toDto(arrival.order);
    const { patient, forMember, branch } = (a ?? o)!;
    const [account, family, visitPaid, labPaid, visitMoney, labMoney] = await Promise.all([
      userService.getById(patient.id),
      forMember ? familyService.listMine(patient.id) : [],
      a && paidFor('appointment', a.id),
      o && paidFor('lab_order', o.id),
      a && paymentService.moneyFor('appointment', a.id),
      o && paymentService.moneyFor('lab_order', o.id),
    ]);
    // A family member may have been removed since: then only the name on the booking is left.
    const person = forMember ? family.find((m) => m.id === forMember.id) : account;
    return {
      ...dto,
      branch,
      ...(patient.email && { email: patient.email }),
      ...(person?.dateOfBirth && { dateOfBirth: person.dateOfBirth }),
      ...(person?.gender && { gender: person.gender }),
      ...(forMember && { relation: forMember.relation }),
      ...(a && {
        visitDetails: {
          endsAt: a.endsAt,
          baseFee: a.baseFee,
          discount: a.discount,
          ...(visitPaid && { paid: visitPaid }),
          bookedBy: a.bookedBy,
          createdAt: a.createdAt,
          rescheduleCount: a.rescheduleCount,
          ...(a.originalStartsAt && { originalStartsAt: a.originalStartsAt }),
          ...(a.missedSlotAt && { missedSlotAt: a.missedSlotAt }),
          ...(a.calledAt && { calledAt: a.calledAt }),
          ...(a.completedAt && { completedAt: a.completedAt }),
        },
      }),
      ...(o && {
        labDetails: {
          subtotal: o.subtotal,
          discount: o.discount,
          ...(labPaid && { paid: labPaid }),
          bookedBy: o.bookedBy,
          createdAt: o.createdAt,
          ...(o.checkedInAt && { checkedInAt: o.checkedInAt }),
          ...(o.sampleCollectedAt && { sampleCollectedAt: o.sampleCollectedAt }),
        },
      }),
      refunds: [...(visitMoney?.refunds ?? []), ...(labMoney?.refunds ?? [])].map((r) => ({
        id: r.id,
        label: refundLabel(r),
        amount: r.amount,
        status: r.status,
        method: r.method,
        createdAt: r.createdAt,
      })),
    };
  },

  /**
   * One click for the whole booking: into the doctor's live queue and the lab's sample queue, which
   * then run on their own, in whichever order suits the patient. With `parts`, only what they came
   * for. Again on somebody already checked in: nothing changes, so a double click is harmless.
   */
  async checkIn(branchId: string, id: string, { parts }: DeskPartsInput) {
    const dto = await at(branchId, id);
    const wanted = (part: DeskPart) => (parts ? parts.includes(part) : true);
    if (parts?.some((part) => !dto[part])) throw AppError.badRequest('That is not part of this booking');

    // The doctor's side first: it has the rules about the day. Asked for by name, it says why not.
    const visit = wanted('visit') ? dto.visit : undefined;
    const visitHere = visit?.state === 'waiting' || visit?.state === 'with_doctor';
    if (visit && !visitHere && (visit.canCheckIn || parts || !dto.lab)) await checkInVisit(visit.id);

    const lab = wanted('lab') ? dto.lab : undefined;
    const askedFor = parts || !dto.visit; // tests booked for a later day are only done early on request
    if (lab && (askedFor || (lab.canCheckIn && !lab.early))) await labOrderService.checkIn(lab.id);

    const after = await at(branchId, id);
    if (!parts && after.state !== 'here' && after.state !== 'done')
      throw AppError.badRequest('Nothing in this booking can be checked in today');
    return after;
  },

  async undoCheckIn(branchId: string, id: string, { parts }: DeskPartsInput) {
    const { visit, lab } = await at(branchId, id);
    const undo = {
      visit: visit && (parts?.includes('visit') ?? visit.canUndoCheckIn),
      lab: lab && (parts?.includes('lab') ?? lab.canUndoCheckIn),
    };
    if (!undo.visit && !undo.lab) throw AppError.badRequest('This check-in can no longer be undone');
    if (undo.visit) await appointmentService.undoCheckIn(visit!.id);
    if (undo.lab) await labOrderService.undoCheckIn(lab!.id);
    return at(branchId, id);
  },

  /** Takes what is due at the counter: one payment, and one invoice, for both parts. */
  async pay(branchId: string, id: string, { method, parts }: DeskPaymentInput, actor: AuthUser) {
    const arrival = await findArrival(branchId, id);
    const { visit, lab } = await arrivalDto(arrival);
    const unpaid = (part: DeskPart, x?: { state: string; payment: string }) =>
      x &&
      x.payment === 'unpaid' &&
      x.state !== 'cancelled' &&
      x.state !== 'missed' &&
      (parts?.includes(part) ?? true);
    const items = [
      ...(unpaid('visit', visit) ? [{ purpose: 'appointment' as const, referenceId: visit!.id }] : []),
      ...(unpaid('lab', lab) ? [{ purpose: 'lab_order' as const, referenceId: lab!.id }] : []),
    ];
    if (!items.length) throw AppError.conflict('There is nothing left to pay');
    if (items.length === 1) await paymentService.recordCounter({ ...items[0]!, method }, actor);
    else {
      const bill = await billService.create({ items }, this.patientOf(arrival));
      await paymentService.recordCounter({ purpose: 'combined', referenceId: bill.id, method }, actor);
    }
    return at(branchId, id);
  },

  patientOf({ visit, order }: Arrival) {
    return (visit ? appointmentService.toDto(visit) : labOrderService.toDto(order!)).patient.id;
  },

  /** Cash handed back for what was cancelled after it was paid at the hospital. */
  async giveBack(branchId: string, id: string, actor: AuthUser) {
    const { visit, lab } = await at(branchId, id);
    const done = await paymentService.completeManualRefunds(
      [visit?.id, lab?.id].filter((x) => x !== undefined),
      actor,
    );
    if (!done) throw AppError.conflict('There is nothing left to give back');
    return at(branchId, id);
  },

  /** The invoice without the names of the tests, which the reception isn't told. */
  async invoice(branchId: string, id: string, part: DeskPart | undefined, actor: AuthUser) {
    const { visit, lab } = await at(branchId, id);
    const paid = (x?: { payment: string }) => x?.payment === 'paid' || x?.payment === 'refunded';
    const which = part ?? (paid(visit) || !lab ? 'visit' : 'lab');
    const item =
      which === 'visit'
        ? visit && { purpose: 'appointment' as const, referenceId: visit.id }
        : lab && { purpose: 'lab_order' as const, referenceId: lab.id };
    if (!item) throw AppError.notFound('That is not part of this booking');
    return paymentService.invoiceFor(item, actor, { hideTests: true });
  },
};
