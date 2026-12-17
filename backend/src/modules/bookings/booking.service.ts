import { randomBytes } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { logger } from '../../core/logger.js';
import { hospitalToday } from '../../core/time/hospital-time.js';
import { appointmentService, type Appointment } from '../appointments/index.js';
import { diagnosticTestService } from '../diagnostics/index.js';
import { doctorService } from '../doctors/index.js';
import { familyService, toForMemberDto } from '../family/index.js';
import { activeItems, expectedAt, labOrderService, withoutTest, type LabOrder } from '../lab-orders/index.js';
import { paymentService } from '../payments/index.js';
import { settingsService } from '../settings/index.js';
import { userService } from '../users/index.js';
import { CombinedBookingModel, type CombinedBooking } from './booking.model.js';
import { bookingStatus, isClosed, labProgress, visitProgress } from './booking.status.js';
import type {
  BookingDto,
  CancelDto,
  CreateBookingInput,
  DoctorLabDto,
  LabQueueDto,
  LabQueueQuery,
  LabTicketDto,
  MyBookingsQuery,
  SampleCardDto,
} from './booking.validators.js';

/** A booking missing one of its parts after this long was cut short while being made: let its parts go. */
const UNFINISHED_AFTER_MS = 60_000;

/** A booking with both of its parts as they are now. */
export interface LoadedBooking {
  booking: CombinedBooking;
  visit: Appointment;
  order: LabOrder;
}

/** No 0/O or 1/I: it is read out at the reception. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newBookingNo = () => `BK-${[...randomBytes(8)].map((b) => ALPHABET[b % 32]).join('')}`;

const memberIdOf = (x: { forPerson?: { memberId: Types.ObjectId } }) => x.forPerson?.memberId.toString();
const branchOf = (x: { branchId: Types.ObjectId }) => toRef(x.branchId as Parameters<typeof toRef>[0]).id;

/** Adds the visits and orders; a booking left half-made (the server stopped) gives its part back. */
async function withParts(bookings: CombinedBooking[]): Promise<LoadedBooking[]> {
  if (!bookings.length) return [];
  const [visits, orders] = await Promise.all([
    appointmentService.getRecords(bookings.map((b) => b.appointmentId.toString())),
    labOrderService.getRecords(bookings.map((b) => b.labOrderId.toString())),
  ]);
  const loaded: LoadedBooking[] = [];
  for (const booking of bookings) {
    const visit = visits.get(booking.appointmentId.toString());
    const order = orders.get(booking.labOrderId.toString());
    if (visit && order) loaded.push({ booking, visit, order });
    else if (booking.createdAt.getTime() < Date.now() - UNFINISHED_AFTER_MS) await ungroup(booking);
  }
  return loaded;
}

async function ungroup(booking: CombinedBooking) {
  await appointmentService.leave(booking.appointmentId.toString(), booking._id);
  await labOrderService.leave(booking.labOrderId.toString(), booking._id);
  await CombinedBookingModel.deleteOne({ _id: booking._id }).exec();
}

/** The patient's own visit that tests can be added to. */
async function existingVisit(id: string, actor: AuthUser) {
  await appointmentService.getById(id, actor); // 404 unless it is theirs
  const a = await appointmentService.getRecord(id);
  if (a.mode === 'video' || a.mode === 'home_visit')
    throw AppError.badRequest('Lab tests can only be added to a hospital visit');
  // Just booked in the app, its payment still to come: the tests join it and are paid together.
  const waiting = a.status === 'pending_payment' && (a.holdExpiresAt?.getTime() ?? 0) > Date.now();
  if ((a.status !== 'booked' && !waiting) || a.startsAt <= new Date())
    throw AppError.badRequest('Lab tests can only be added to an appointment still to come');
  return a;
}

/** The patient's own lab order that a doctor visit can be added to. */
async function existingOrder(id: string, actor: AuthUser) {
  await labOrderService.getById(id, actor);
  const o = await labOrderService.getRecord(id);
  const waiting = o.status === 'pending_payment' && (o.holdExpiresAt?.getTime() ?? 0) > Date.now();
  if ((o.status !== 'ordered' && !waiting) || o.date < hospitalToday())
    throw AppError.badRequest('A doctor visit can only be added to lab tests still to be done');
  return o;
}

function assertSameBranch(a: string, b: string) {
  if (a !== b)
    throw AppError.badRequest(
      'The doctor and the lab tests are at different branches. Choose both at the same branch to book them together.',
    );
}

/** Reserves the pair, before anything new is booked: the unique indexes let each part in once. */
async function reserve(
  data: Omit<CombinedBooking, '_id' | 'bookingNo' | 'createdAt' | 'updatedAt'>,
): Promise<CombinedBooking> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return (await CombinedBookingModel.create({ ...data, bookingNo: newBookingNo() })).toObject();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      const other = await CombinedBookingModel.findOne({
        $or: [{ appointmentId: data.appointmentId }, { labOrderId: data.labOrderId }],
      })
        .lean<CombinedBooking>()
        .exec();
      if (!other) continue; // only the number was taken
      await withParts([other]); // lets go of one that was cut short
      if (await CombinedBookingModel.exists({ _id: other._id }))
        throw AppError.conflict('This is already part of a combined booking');
    }
  }
  throw AppError.conflict('Could not book this just now, please try again');
}

const no = (reason: string): CancelDto => ({ allowed: false, refund: 0, reason });

async function toDto({ booking, visit, order }: LoadedBooking, validityDays: number): Promise<BookingDto> {
  const today = hospitalToday();
  const a = appointmentService.toDto(visit, validityDays);
  const o = labOrderService.toDto(order, { forPatient: true });
  const [visitMoney, labMoney] = await Promise.all([
    paymentService.moneyFor('appointment', a.id),
    paymentService.moneyFor('lab_order', o.id),
  ]);
  const held = (m: typeof visitMoney) => m.paid - m.refunds.reduce((sum, r) => sum + r.amount, 0);
  const refunds = [...visitMoney.refunds, ...labMoney.refunds];
  const refundSum = (done: boolean) =>
    refunds.filter((r) => (r.status === 'done') === done).reduce((sum, r) => sum + r.amount, 0);
  const visitLive = a.status !== 'cancelled' && a.status !== 'no_show' && a.status !== 'expired';
  const labLive = o.status !== 'cancelled' && o.status !== 'expired';

  const visitCancel = (): CancelDto => {
    if (a.status === 'cancelled') return no('Already cancelled');
    if (a.status === 'missed') return no('This visit was missed: pick a new time instead');
    if (a.status === 'expired') return no('This visit expired');
    if (a.status === 'pending_payment') return { allowed: true, refund: 0 }; // nothing paid yet
    if (a.status !== 'booked') return no('The visit has already started');
    if (visit.startsAt <= new Date()) return no('The appointment time has passed');
    return { allowed: true, refund: held(visitMoney) };
  };
  const labBlocked =
    o.status === 'cancelled'
      ? no('Already cancelled')
      : o.status === 'expired'
        ? no('These lab tests expired')
        : o.status !== 'ordered' && o.status !== 'pending_payment'
          ? no('The sample is already taken')
          : null;
  const labHeld = held(labMoney);
  const lastTest = activeItems(order).length === 1; // it takes the whole order with it
  const testCancel = (i: LabOrder['items'][number]): CancelDto => {
    if (i.cancelledAt) return no('Already cancelled');
    if (labBlocked) return labBlocked;
    return {
      allowed: true,
      refund: lastTest ? labHeld : labHeld > 0 ? withoutTest(order, i.price).off : 0,
    };
  };

  return {
    id: booking._id.toString(),
    bookingNo: booking.bookingNo,
    status: bookingStatus([visitProgress(a, today), labProgress(order, today)]),
    branch: a.branch,
    ...(booking.forPerson && { forMember: toForMemberDto(booking.forPerson) }),
    appointment: a,
    labOrder: o,
    cancel: {
      appointment: visitCancel(),
      labOrder: labBlocked ?? { allowed: true, refund: labHeld },
      tests: Object.fromEntries(order.items.map((i) => [i.testId.toString(), testCancel(i)])),
    },
    money: {
      total: (visitLive ? a.fee : 0) + (labLive ? o.total : 0),
      paid: visitMoney.paid + labMoney.paid,
      refunded: refundSum(true),
      refundPending: refundSum(false),
      due:
        (visitLive && a.paymentStatus === 'unpaid' ? a.fee : 0) +
        (labLive && o.paymentStatus === 'unpaid' ? o.total : 0),
      invoices: [
        ...new Map([...visitMoney.invoices, ...labMoney.invoices].map((i) => [i.paymentId, i])).values(),
      ],
      refunds,
    },
    createdAt: booking.createdAt.toISOString(),
  };
}

/** Where a doctor visit stands, as much as the lab needs to know. */
function visitState(a: Appointment, today: string): NonNullable<LabTicketDto['doctorVisit']>['state'] {
  if (a.status === 'checked_in') return a.calledAt ? 'with_doctor' : 'waiting';
  if (a.status === 'completed') return 'done';
  if (a.status === 'booked') return a.date > today ? 'later' : 'expected';
  return 'not_coming';
}

/** Their place in the lab on a day. `here`: given a number at the front desk that day. */
function labState(o: LabOrder, date: string): LabTicketDto['state'] {
  if (o.status === 'report_ready') return 'report_ready';
  if (o.status !== 'ordered') return 'collected';
  return o.ticketDate === date ? 'waiting' : 'expected';
}
const TICKET_ORDER: LabTicketDto['state'][] = ['waiting', 'expected', 'collected', 'report_ready'];
const FOR_DOCTOR: Record<LabTicketDto['state'], DoctorLabDto['state']> = {
  expected: 'not_yet',
  waiting: 'at_lab',
  collected: 'collected',
  report_ready: 'report_ready',
};

/** Whole years between a date of birth (YYYY-MM-DD) and a day. */
function ageOn(dateOfBirth: string | undefined, day: string) {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}/.test(dateOfBirth)) return undefined;
  const years = Number(day.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  const age = day.slice(5, 10) < dateOfBirth.slice(5, 10) ? years - 1 : years;
  return age >= 0 && age < 150 ? age : undefined;
}

const TEST_STATUS: Record<LabOrder['status'], SampleCardDto['tests'][number]['status']> = {
  pending_payment: 'to_collect',
  ordered: 'to_collect',
  sample_collected: 'collected',
  processing: 'processing',
  report_ready: 'report_ready',
  cancelled: 'cancelled',
  expired: 'cancelled', // never on the lab's list: the patient didn't come in time
};

function toTicket(order: LabOrder, date: string, group?: LoadedBooking): LabTicketDto {
  const o = labOrderService.toDto(order);
  const state = labState(order, date);
  const items = activeItems(order);
  const reports = items.flatMap((i) => expectedAt(order, i) ?? []);
  return {
    orderId: o.id,
    orderNo: o.orderNo,
    ...(o.ticketDate === date && o.ticketNo && { ticketNo: o.ticketNo }),
    ...(group && { bookingNo: group.booking.bookingNo }),
    name: o.forMember?.name ?? o.patient.name,
    ...(o.patient.phone && { phone: o.patient.phone }),
    branch: o.branch,
    date: o.date,
    collectionWindow: o.collectionWindow,
    state,
    status: o.status,
    tests: items.map((i) => ({
      name: i.name,
      code: i.code,
      ...(i.sampleType && { sampleType: i.sampleType }),
      ...(i.fastingHours && { fastingHours: i.fastingHours }),
      ...(i.includes?.length && {
        includes: i.includes.map((x) => ({
          name: x.name,
          code: x.code,
          ...(x.sampleType && { sampleType: x.sampleType }),
        })),
      }),
    })),
    ...(o.notes && { notes: o.notes }),
    paymentStatus: o.paymentStatus,
    total: o.total,
    ...(state === 'waiting' && o.checkedInAt && { checkedInAt: o.checkedInAt }),
    ...(o.sampleCollectedAt && { sampleCollectedAt: o.sampleCollectedAt }),
    ...(state === 'collected' &&
      reports.length && {
        reportExpectedAt: new Date(Math.max(...reports.map((d) => d.getTime()))).toISOString(),
      }),
    ...(group && {
      doctorVisit: {
        time: appointmentService.toDto(group.visit).time,
        state: visitState(group.visit, hospitalToday()),
      },
    }),
  };
}

export const bookingService = {
  async create(input: CreateBookingInput, actor: AuthUser): Promise<BookingDto> {
    const visit = input.appointmentId ? await existingVisit(input.appointmentId, actor) : null;
    const order = input.labOrderId ? await existingOrder(input.labOrderId, actor) : null;

    // One branch...
    const branchId = visit
      ? branchOf(visit)
      : (await doctorService.getBookable(input.appointment!.doctorId)).branch.id;
    if (order) assertSameBranch(branchId, branchOf(order));
    if (input.branchId) assertSameBranch(branchId, input.branchId);
    if (input.lab) await diagnosticTestService.orderable(input.lab.testIds, branchId);

    // ...and one person.
    const people = [visit, order].filter((x) => x !== null).map(memberIdOf);
    if (input.familyMemberId !== undefined || !people.length) people.push(input.familyMemberId);
    if (new Set(people).size > 1)
      throw AppError.badRequest(
        'The appointment and the lab tests are for different people: book them separately',
      );
    const memberId = people[0];
    const forPerson = memberId
      ? ((visit ?? order)?.forPerson ?? (await familyService.forPerson(actor.id, memberId)))
      : undefined;

    const booking = await reserve({
      patientId: new Types.ObjectId(actor.id),
      ...(forPerson && { forPerson }),
      branchId: new Types.ObjectId(branchId),
      appointmentId: visit?._id ?? new Types.ObjectId(),
      labOrderId: order?._id ?? new Types.ObjectId(),
    });
    const appointmentId = booking.appointmentId.toString();
    const labOrderId = booking.labOrderId.toString();
    let bookedVisit = false;
    try {
      if (visit && !(await appointmentService.join(appointmentId, booking._id)))
        throw AppError.conflict('This appointment was changed meanwhile, please try again');
      if (order && !(await labOrderService.join(labOrderId, booking._id)))
        throw AppError.conflict('This lab order was changed meanwhile, please try again');
      if (input.appointment) {
        await appointmentService.book({ ...input.appointment, familyMemberId: memberId }, actor, {
          _id: booking.appointmentId,
          combinedBookingId: booking._id,
        });
        bookedVisit = true;
      }
      if (input.lab)
        await labOrderService.create({ ...input.lab, branchId, familyMemberId: memberId }, actor, {
          _id: booking.labOrderId,
          combinedBookingId: booking._id,
        });
    } catch (err) {
      // All or nothing: what was there before stays as it was, on its own.
      if (bookedVisit)
        await appointmentService
          .applyStatus(
            appointmentId,
            'cancelled',
            'The lab tests could not be booked with it',
            undefined,
            'none',
          )
          .catch((e: unknown) => logger.error({ err: e, appointmentId }, 'Half-made booking not undone'));
      await ungroup(booking);
      throw err;
    }
    // Everything went through: a visit already booked (nothing to pay) can be announced now.
    if (input.appointment) await appointmentService.announceBooked(appointmentId);
    return this.get(booking._id.toString(), actor);
  },

  /** A patient's own. Staff use the appointment, lab and front desk views, each with their own rights. */
  async get(id: string, actor: AuthUser): Promise<BookingDto> {
    const booking = await CombinedBookingModel.findOne({ _id: id, patientId: actor.id })
      .lean<CombinedBooking>()
      .exec();
    const [loaded] = booking ? await withParts([booking]) : [];
    if (!loaded) throw AppError.notFound('Booking not found');
    return toDto(loaded, await settingsService.appointmentValidityDays());
  },

  async listMine(patientId: string, { page, limit, scope }: MyBookingsQuery) {
    const bookings = await CombinedBookingModel.find({ patientId })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean<CombinedBooking[]>()
      .exec();
    const today = hospitalToday();
    const validityDays = await settingsService.appointmentValidityDays();
    // Whether a booking is open depends on both parts, so it is worked out here, not in the query.
    const matching = (await withParts(bookings)).filter(({ visit, order }) => {
      const status = bookingStatus([
        visitProgress(appointmentService.toDto(visit, validityDays), today),
        labProgress(order, today),
      ]);
      return isClosed(status) === (scope === 'closed');
    });
    if (scope === 'open') {
      const next = ({ visit, order }: LoadedBooking) =>
        visit.status === 'booked' || visit.status === 'checked_in'
          ? visit.startsAt.getTime()
          : Date.parse(order.date);
      matching.sort((x, y) => next(x) - next(y));
    }
    const shown = matching.slice((page - 1) * limit, page * limit);
    return {
      items: await Promise.all(shown.map((b) => toDto(b, validityDays))),
      meta: buildPaginationMeta({ page, limit }, matching.length),
    };
  },

  /** Bookings by id, with their parts (the front desk shows each as one arrival). */
  async byIds(ids: Types.ObjectId[]) {
    if (!ids.length) return [];
    return withParts(
      await CombinedBookingModel.find({ _id: { $in: ids } })
        .lean<CombinedBooking[]>()
        .exec(),
    );
  },

  /** By its own id, or that of its visit or lab order. */
  async findFor(id: string) {
    const booking = await CombinedBookingModel.findOne({
      $or: [{ _id: id }, { appointmentId: id }, { labOrderId: id }],
    })
      .lean<CombinedBooking>()
      .exec();
    return booking ? ((await withParts([booking]))[0] ?? null) : null;
  },

  /** The lab's day: who is waiting to give a sample, who is expected, and what is done. */
  async labQueue({ branchId, date = hospitalToday() }: LabQueueQuery): Promise<LabQueueDto> {
    const orders = await labOrderService.branchDay(branchId, date);
    const groups = new Map(
      (await this.byIds(orders.flatMap((o) => o.combinedBookingId ?? []))).map((g) => [
        g.order._id.toString(),
        g,
      ]),
    );
    const tickets = orders.map((o) => toTicket(o, date, groups.get(o._id.toString())));
    const count = (state: LabTicketDto['state']) => tickets.filter((t) => t.state === state).length;
    return {
      date,
      summary: {
        waiting: count('waiting'),
        expected: count('expected'),
        collected: count('collected'),
        reportReady: count('report_ready'),
      },
      tickets: tickets.sort(
        (x, y) =>
          TICKET_ORDER.indexOf(x.state) - TICKET_ORDER.indexOf(y.state) ||
          (x.ticketNo ?? 0) - (y.ticketNo ?? 0),
      ),
    };
  },

  /**
   * One person at the sample counter (lab staff): identity, tests with their status, fasting and
   * preparation, branch, and whether the order is confirmed and paid. Orders still waiting for
   * their online payment are not the lab's yet.
   */
  async sampleCard(orderId: string): Promise<SampleCardDto> {
    const order = await labOrderService.getRecord(orderId).catch(() => null);
    if (!order || order.status === 'pending_payment') throw AppError.notFound('Lab order not found');
    const o = labOrderService.toDto(order);
    const today = hospitalToday();
    const [group, preparations, profile] = await Promise.all([
      order.combinedBookingId ? this.findFor(orderId) : null,
      diagnosticTestService.preparations(order.items.map((i) => i.testId.toString())),
      order.forPerson
        ? familyService.profile(order.forPerson.memberId.toString())
        : userService.getById(o.patient.id).catch(() => null),
    ]);
    const state = labState(order, today);
    const active = activeItems(order);
    return {
      orderId: o.id,
      orderNo: o.orderNo,
      ...(group && { bookingNo: group.booking.bookingNo }),
      ...(o.ticketDate === today && o.ticketNo && { ticketNo: o.ticketNo }),
      person: {
        name: o.forMember?.name ?? o.patient.name,
        ...(ageOn(profile?.dateOfBirth, today) !== undefined && { age: ageOn(profile?.dateOfBirth, today) }),
        ...(profile?.gender && { gender: profile.gender }),
        ...(order.forPerson && { relation: order.forPerson.relation }),
        ...(o.patient.phone && { phone: o.patient.phone }),
      },
      state,
      ...(state === 'waiting' && o.checkedInAt && { checkedInAt: o.checkedInAt }),
      ...(o.sampleCollectedAt && { sampleCollectedAt: o.sampleCollectedAt }),
      date: o.date,
      collectionWindow: o.collectionWindow,
      tests: order.items.map((i) => {
        const preparation = preparations.get(i.testId.toString());
        return {
          name: i.name,
          code: i.code,
          ...(i.sampleType && { sampleType: i.sampleType }),
          ...(i.fastingHours && { fastingHours: i.fastingHours }),
          ...(preparation && { preparation }),
          ...(i.includes?.length && {
            includes: i.includes.map((x) => ({
              name: x.name,
              code: x.code,
              ...(x.sampleType && { sampleType: x.sampleType }),
            })),
          }),
          status: i.cancelledAt ? 'cancelled' : TEST_STATUS[order.status],
        };
      }),
      fastingHours: Math.max(0, ...active.map((i) => i.fastingHours ?? 0)),
      branch: o.branch,
      orderStatus: o.status,
      paymentStatus: o.paymentStatus,
      free: o.total === 0,
      ...(o.notes && { notes: o.notes }),
    };
  },

  /** For the doctor the account is linked to: how far the lab tests booked with the day's visits are. */
  async doctorLabs(actor: AuthUser, date?: string, doctorId?: string): Promise<DoctorLabDto[]> {
    const { board } = await appointmentService.myDay(actor, date, doctorId);
    const ids = (board?.entries ?? []).flatMap((a) =>
      a.combinedBookingId ? [new Types.ObjectId(a.combinedBookingId)] : [],
    );
    return (await this.byIds(ids))
      .filter((g) => g.order.status !== 'cancelled')
      .map((g) => ({
        appointmentId: g.visit._id.toString(),
        tests: activeItems(g.order).length,
        state: FOR_DOCTOR[labState(g.order, hospitalToday())],
      }));
  },
};
