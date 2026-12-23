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
import { homeCollectionService, type HomeCollectionBooking } from '../home-collection/index.js';
import { homeVisitService, type HomeVisit } from '../home-visits/index.js';
import { activeItems, expectedAt, labOrderService, withoutTest, type LabOrder } from '../lab-orders/index.js';
import { paymentService } from '../payments/index.js';
import { settingsService } from '../settings/index.js';
import { teleconsultService } from '../teleconsult/index.js';
import { userService } from '../users/index.js';
import { CombinedBookingModel, type CombinedBooking } from './booking.model.js';
import {
  bookingStatus,
  homeCollectionProgress,
  homeVisitProgress,
  isClosed,
  labProgress,
  visitProgress,
  type Progress,
} from './booking.status.js';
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

/** A booking with both of its parts as they are now, whatever kind they are. */
interface AnyBooking {
  booking: CombinedBooking;
  /** At the hospital, by video, or the appointment of a home visit. */
  visit: Appointment;
  homeVisit?: HomeVisit;
  consultationId?: string;
  /** One of the two. */
  order?: LabOrder;
  collection?: HomeCollectionBooking;
}

/** A visit at the hospital with tests at its lab: one arrival at the reception, one lab ticket. */
export interface LoadedBooking extends AnyBooking {
  order: LabOrder;
}

const atHospital = (a: Appointment) => (a.mode ?? 'in_person') === 'in_person';
const isClinic = (g: AnyBooking): g is LoadedBooking => Boolean(g.order) && atHospital(g.visit);

/** No 0/O or 1/I: it is read out at the reception. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newBookingNo = () => `BK-${[...randomBytes(8)].map((b) => ALPHABET[b % 32]).join('')}`;

const memberIdOf = (x: { forPerson?: { memberId: Types.ObjectId } }) => x.forPerson?.memberId.toString();
const branchOf = (x: { branchId: Types.ObjectId }) => toRef(x.branchId as Parameters<typeof toRef>[0]).id;
const ids = (values: (Types.ObjectId | undefined)[]) => values.flatMap((v) => (v ? [v.toString()] : []));

/** Adds the parts; a booking left half-made (the server stopped) gives its parts back. */
async function withParts(bookings: CombinedBooking[]): Promise<AnyBooking[]> {
  if (!bookings.length) return [];
  const appointmentIds = bookings.map((b) => b.appointmentId.toString());
  const [visits, orders, collections, homeVisits, consultations] = await Promise.all([
    appointmentService.getRecords(appointmentIds),
    labOrderService.getRecords(ids(bookings.map((b) => b.labOrderId))),
    homeCollectionService.parts(ids(bookings.map((b) => b.homeCollectionId))),
    homeVisitService.byAppointments(appointmentIds),
    teleconsultService.idsByAppointment(appointmentIds),
  ]);
  const loaded: AnyBooking[] = [];
  for (const booking of bookings) {
    const visit = visits.get(booking.appointmentId.toString());
    const order = booking.labOrderId && orders.get(booking.labOrderId.toString());
    const collection = booking.homeCollectionId && collections.get(booking.homeCollectionId.toString());
    if (visit && (order || collection)) {
      const id = visit._id.toString();
      const homeVisit = homeVisits.get(id);
      const consultationId = consultations.get(id);
      loaded.push({
        booking,
        visit,
        ...(order && { order }),
        ...(collection && { collection }),
        ...(homeVisit && { homeVisit }),
        ...(consultationId && { consultationId }),
      });
    } else if (booking.createdAt.getTime() < Date.now() - UNFINISHED_AFTER_MS) await ungroup(booking);
  }
  return loaded;
}

async function ungroup(booking: CombinedBooking) {
  await appointmentService.leave(booking.appointmentId.toString(), booking._id);
  if (booking.labOrderId) await labOrderService.leave(booking.labOrderId.toString(), booking._id);
  if (booking.homeCollectionId)
    await homeCollectionService.leave(booking.homeCollectionId.toString(), booking._id);
  await CombinedBookingModel.deleteOne({ _id: booking._id }).exec();
}

/** The patient's own doctor appointment that tests can be added to: still to come. */
async function existingVisit(id: string, actor: AuthUser) {
  await appointmentService.getById(id, actor); // 404 unless it is theirs
  const a = await appointmentService.getRecord(id);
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

/** The patient's own home collection that a doctor can be added to: not under way yet. */
async function existingCollection(id: string, actor: AuthUser) {
  const c = await homeCollectionService.part(id, actor.id);
  if (!c) throw AppError.notFound('Home collection booking not found');
  if (homeCollectionProgress(c.status) !== 'pending' || c.status === 'reschedule_required')
    throw AppError.badRequest('A doctor can only be added to a home collection still to come');
  return c;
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
        $or: [
          { appointmentId: data.appointmentId },
          ...(data.labOrderId ? [{ labOrderId: data.labOrderId }] : []),
          ...(data.homeCollectionId ? [{ homeCollectionId: data.homeCollectionId }] : []),
        ],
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

/** Where each part stands, the doctor first. */
function progressOf(g: AnyBooking, validityDays: number, today = hospitalToday()): Progress[] {
  const doctor = g.homeVisit
    ? homeVisitProgress(g.homeVisit.status)
    : visitProgress(appointmentService.toDto(g.visit, validityDays), today);
  const tests = g.order ? labProgress(g.order, today) : homeCollectionProgress(g.collection!.status);
  return [doctor, tests];
}

const iso = (d?: Date) => d?.toISOString();

async function toDto(g: AnyBooking, validityDays: number): Promise<BookingDto> {
  const { booking, visit, order, collection, homeVisit } = g;
  const a = appointmentService.toDto(visit, validityDays);
  const o = order && labOrderService.toDto(order, { forPatient: true });
  const doctorPart = homeVisit
    ? { purpose: 'home_visit' as const, id: homeVisit._id.toString() }
    : { purpose: 'appointment' as const, id: a.id };
  const [visitMoney, labMoney] = await Promise.all([
    paymentService.moneyFor(doctorPart.purpose, doctorPart.id),
    o
      ? paymentService.moneyFor('lab_order', o.id)
      : paymentService.moneyFor('home_collection', collection!._id.toString()),
  ]);
  const held = (m: typeof visitMoney) => m.paid - m.refunds.reduce((sum, r) => sum + r.amount, 0);
  const refunds = [...visitMoney.refunds, ...labMoney.refunds];
  const refundSum = (done: boolean) =>
    refunds.filter((r) => (r.status === 'done') === done).reduce((sum, r) => sum + r.amount, 0);
  // A home collection keeps its own refunds, not on the payment.
  const homeBack = collection?.refundedAmount ?? 0;
  const homeBackDone = collection?.paymentStatus === 'refunded';

  const doctorFee = homeVisit ? homeVisit.pricing.total : a.fee;
  const doctorLive = homeVisit
    ? !['cancelled', 'expired'].includes(homeVisit.status)
    : a.status !== 'cancelled' && a.status !== 'no_show' && a.status !== 'expired';
  const doctorUnpaid = (homeVisit?.paymentStatus ?? a.paymentStatus) === 'unpaid';
  const testsTotal = o ? o.total : collection!.pricing.total;
  const testsLive = o
    ? o.status !== 'cancelled' && o.status !== 'expired'
    : !['cancelled', 'rejected', 'expired'].includes(collection!.status);
  const testsUnpaid = (o ? o.paymentStatus : collection!.paymentStatus) === 'unpaid';

  const visitCancel = (): CancelDto => {
    if (!atHospital(visit)) return no('Move or cancel it from its own page');
    if (a.status === 'cancelled') return no('Already cancelled');
    if (a.status === 'missed') return no('This visit was missed: pick a new time instead');
    if (a.status === 'expired') return no('This visit expired');
    if (a.status === 'pending_payment') return { allowed: true, refund: 0 }; // nothing paid yet
    if (a.status !== 'booked') return no('The visit has already started');
    if (visit.startsAt <= new Date()) return no('The appointment time has passed');
    return { allowed: true, refund: held(visitMoney) };
  };
  const labBlocked = !o
    ? null
    : o.status === 'cancelled'
      ? no('Already cancelled')
      : o.status === 'expired'
        ? no('These lab tests expired')
        : o.status !== 'ordered' && o.status !== 'pending_payment'
          ? no('The sample is already taken')
          : null;
  const labHeld = held(labMoney);
  const lastTest = order ? activeItems(order).length === 1 : false; // it takes the whole order with it
  const testCancel = (i: LabOrder['items'][number]): CancelDto => {
    if (i.cancelledAt) return no('Already cancelled');
    if (labBlocked) return labBlocked;
    return {
      allowed: true,
      refund: lastTest ? labHeld : labHeld > 0 ? withoutTest(order!, i.price).off : 0,
    };
  };
  const c = collection;

  return {
    id: booking._id.toString(),
    bookingNo: booking.bookingNo,
    doctorAt: homeVisit ? 'home' : visit.mode === 'video' ? 'video' : 'hospital',
    testsAt: o ? 'lab' : 'home',
    status: bookingStatus(progressOf(g, validityDays)),
    // Where the patient goes: the lab for tests there, else the doctor's branch.
    branch: o ? o.branch : a.branch,
    ...(booking.forPerson && { forMember: toForMemberDto(booking.forPerson) }),
    appointment: a,
    ...(g.consultationId && { consultationId: g.consultationId }),
    ...(homeVisit && {
      homeVisit: {
        id: homeVisit._id.toString(),
        visitNo: homeVisit.visitNo,
        status: homeVisit.status,
        date: a.date,
        time: a.time,
        total: homeVisit.pricing.total,
        paymentStatus: homeVisit.paymentStatus,
        ...(homeVisit.holdExpiresAt && { holdExpiresAt: iso(homeVisit.holdExpiresAt) }),
      },
    }),
    ...(o && { labOrder: o }),
    ...(c && {
      homeCollection: {
        id: c._id.toString(),
        bookingNo: c.bookingNo,
        status: c.status,
        date: c.date,
        slotStart: c.slotStart,
        slotEnd: c.slotEnd,
        tests: c.items.map((i) => ({ id: i.testId.toString(), name: i.name })),
        address: [c.address.houseNo, c.address.street, c.address.locality, c.address.city, c.address.pincode]
          .filter(Boolean)
          .join(', '),
        total: c.pricing.total,
        paymentStatus: c.paymentStatus,
        ...(c.status === 'pending_payment' && c.holdExpiresAt && { holdExpiresAt: iso(c.holdExpiresAt) }),
      },
    }),
    cancel: {
      appointment: visitCancel(),
      ...(o && { labOrder: labBlocked ?? { allowed: true, refund: labHeld } }),
      tests: order ? Object.fromEntries(order.items.map((i) => [i.testId.toString(), testCancel(i)])) : {},
    },
    money: {
      total: (doctorLive ? doctorFee : 0) + (testsLive ? testsTotal : 0),
      paid: visitMoney.paid + labMoney.paid,
      refunded: refundSum(true) + (homeBackDone ? homeBack : 0),
      refundPending: refundSum(false) + (homeBackDone ? 0 : homeBack),
      due: (doctorLive && doctorUnpaid ? doctorFee : 0) + (testsLive && testsUnpaid ? testsTotal : 0),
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
    const collection = input.homeCollectionId
      ? await existingCollection(input.homeCollectionId, actor)
      : null;

    // A visit at the hospital and tests at its lab are at one branch; the others need not be.
    const doctorBranch = visit
      ? branchOf(visit)
      : (await doctorService.getBookable(input.appointment!.doctorId)).branch.id;
    const atLab = Boolean(order || input.lab);
    const clinic = atLab && (!visit || atHospital(visit));
    const branchId = order && !clinic ? branchOf(order) : doctorBranch;
    if (clinic) {
      if (order) assertSameBranch(branchId, branchOf(order));
      if (input.branchId) assertSameBranch(branchId, input.branchId);
    }
    if (input.lab) await diagnosticTestService.orderable(input.lab.testIds, branchId);

    // ...and one person.
    const people = [visit, order, collection].filter((x) => x !== null).map(memberIdOf);
    if (input.familyMemberId !== undefined || !people.length) people.push(input.familyMemberId);
    if (new Set(people).size > 1)
      throw AppError.badRequest(
        'The appointment and the lab tests are for different people: book them separately',
      );
    const memberId = people[0];
    const forPerson = memberId
      ? ((visit ?? order ?? collection)?.forPerson ?? (await familyService.forPerson(actor.id, memberId)))
      : undefined;

    const booking = await reserve({
      patientId: new Types.ObjectId(actor.id),
      ...(forPerson && { forPerson }),
      branchId: new Types.ObjectId(branchId),
      appointmentId: visit?._id ?? new Types.ObjectId(),
      ...(atLab && { labOrderId: order?._id ?? new Types.ObjectId() }),
      ...(collection && { homeCollectionId: collection._id }),
    });
    const appointmentId = booking.appointmentId.toString();
    let bookedVisit = false;
    const form = {
      ...(input.intake && { intake: input.intake }),
      ...(input.membership && { membership: input.membership }),
    };
    try {
      if (visit && !(await appointmentService.join(appointmentId, booking._id, !atHospital(visit))))
        throw AppError.conflict('This appointment was changed meanwhile, please try again');
      if (order && !(await labOrderService.join(order._id.toString(), booking._id)))
        throw AppError.conflict('This lab order was changed meanwhile, please try again');
      if (collection && !(await homeCollectionService.join(collection._id.toString(), booking._id)))
        throw AppError.conflict('This home collection was changed meanwhile, please try again');
      if (input.appointment) {
        await appointmentService.book({ ...input.appointment, ...form, familyMemberId: memberId }, actor, {
          _id: booking.appointmentId,
          combinedBookingId: booking._id,
        });
        bookedVisit = true;
      }
      if (input.lab)
        await labOrderService.create({ ...input.lab, ...form, branchId, familyMemberId: memberId }, actor, {
          _id: booking.labOrderId!,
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
    const matching = (await withParts(bookings)).filter((g) => {
      const status = bookingStatus(progressOf(g, validityDays, today));
      return isClosed(status) === (scope === 'closed');
    });
    if (scope === 'open') {
      const next = ({ visit, order, collection }: AnyBooking) =>
        visit.status === 'booked' || visit.status === 'checked_in'
          ? visit.startsAt.getTime()
          : order
            ? Date.parse(order.date)
            : collection!.startsAt.getTime();
      matching.sort((x, y) => next(x) - next(y));
    }
    const shown = matching.slice((page - 1) * limit, page * limit);
    return {
      items: await Promise.all(shown.map((b) => toDto(b, validityDays))),
      meta: buildPaginationMeta({ page, limit }, matching.length),
    };
  },

  /**
   * Visits at the hospital booked with tests at its lab, by booking id, with their parts: the front
   * desk shows each as one arrival. Other pairs (video, home) are not the hospital's arrivals.
   */
  async byIds(bookingIds: Types.ObjectId[]): Promise<LoadedBooking[]> {
    if (!bookingIds.length) return [];
    const found = await CombinedBookingModel.find({ _id: { $in: bookingIds }, labOrderId: { $exists: true } })
      .lean<CombinedBooking[]>()
      .exec();
    return (await withParts(found)).filter(isClinic);
  },

  /** By its own id, or that of its visit or lab order: a visit at the hospital with tests at its lab. */
  async findFor(id: string): Promise<LoadedBooking | null> {
    const booking = await CombinedBookingModel.findOne({
      $or: [{ _id: id }, { appointmentId: id }, { labOrderId: id }],
    })
      .lean<CombinedBooking>()
      .exec();
    const [loaded] = booking ? await withParts([booking]) : [];
    return loaded && isClinic(loaded) ? loaded : null;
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
