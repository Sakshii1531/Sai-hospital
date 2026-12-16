import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { hospitalToday } from '../../core/time/hospital-time.js';
import { appointmentService, type Appointment } from '../appointments/index.js';
import { bookingService, type LoadedBooking } from '../bookings/index.js';
import { activeItems, labOrderService, type LabOrder } from '../lab-orders/index.js';
import { paymentService } from '../payments/index.js';
import { settingsService } from '../settings/index.js';
import type { DeskArrivalDto, DeskLabDto, DeskVisitDto } from './front-desk.validators.js';

/**
 * The reception's view of who is coming: each booking once, whatever is in it. Built from the
 * visits, the lab orders and the bookings that join them; the fields are picked one by one, so
 * nothing clinical gets through (not even which tests).
 */

/** One booking as stored: a visit, a lab order, or both. */
export interface Arrival {
  booking?: LoadedBooking['booking'];
  visit?: Appointment;
  order?: LabOrder;
}

const VISIT_STATE: Record<Exclude<Appointment['status'], 'checked_in'>, DeskVisitDto['state']> = {
  pending_payment: 'expected',
  booked: 'expected',
  completed: 'done',
  missed: 'missed',
  no_show: 'missed',
  expired: 'expired',
  cancelled: 'cancelled',
};
const PAYMENT = { unpaid: 'unpaid', paid: 'paid', waived: 'nothing_to_pay', refunded: 'refunded' } as const;

function toDeskVisit(record: Appointment, validityDays: number): DeskVisitDto {
  const a = appointmentService.toDto(record, validityDays);
  const today = hospitalToday();
  const state = a.status === 'checked_in' ? (a.calledAt ? 'with_doctor' : 'waiting') : VISIT_STATE[a.status];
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
    ...((a.status === 'missed' || (a.status === 'booked' && a.date < today)) &&
      a.checkInUntil && { validUntil: a.checkInUntil }),
    // Missed but still valid: a walk-in, into today's queue.
    canCheckIn:
      (a.status === 'booked' || a.status === 'missed') &&
      a.date <= today &&
      ((a.status === 'booked' && a.date === today) || (a.checkInUntil ?? '') >= today),
    canUndoCheckIn: state === 'waiting' && !a.missedSlotAt,
  };
}

function toDeskLab(o: LabOrder): DeskLabDto {
  const today = hospitalToday();
  const items = activeItems(o);
  const here = o.status === 'ordered' && o.ticketDate === today;
  const fastingHours = Math.max(0, ...items.map((i) => i.fastingHours ?? 0));
  return {
    id: o._id.toString(),
    orderNo: o.orderNo,
    tests: items.length,
    ...(fastingHours > 0 && { fastingHours }),
    date: o.date,
    ...(o.ticketDate === today && o.ticketNo && { ticketNo: o.ticketNo }),
    state:
      o.status === 'cancelled'
        ? 'cancelled'
        : o.status === 'expired'
          ? 'expired'
          : here
            ? 'waiting'
            : o.status === 'ordered'
              ? 'expected'
              : 'done',
    total: o.total,
    payment: o.total === 0 && o.paymentStatus === 'paid' ? 'nothing_to_pay' : o.paymentStatus,
    ...(o.status === 'ordered' && o.validUntil && o.date < today && { validUntil: o.validUntil }),
    ...(o.collectionWindow && { collectionWindow: o.collectionWindow }),
    canCheckIn: o.status === 'ordered' && !here && (o.validUntil ?? today) >= today,
    early: o.date > today,
    canUndoCheckIn: here,
  };
}

/** The whole booking's place at the desk, from where its parts are. */
function overall(visit?: DeskVisitDto, lab?: DeskLabDto): Pick<DeskArrivalDto, 'state' | 'partlyDone'> {
  const states = [visit?.state, lab?.state].filter((s) => s !== undefined);
  const has = (...wanted: string[]) => states.some((s) => wanted.includes(s));
  const open = has('expected', 'waiting', 'with_doctor');
  return {
    state: has('waiting', 'with_doctor')
      ? 'here'
      : has('expected')
        ? 'expected'
        : has('done')
          ? 'done'
          : has('missed')
            ? 'missed'
            : has('expired')
              ? 'expired'
              : 'cancelled',
    partlyDone: has('done') && open,
  };
}

export async function toArrivalDtos(arrivals: Arrival[]): Promise<DeskArrivalDto[]> {
  const [validityDays, owed] = await Promise.all([
    settingsService.appointmentValidityDays(),
    paymentService.manualRefundsFor(
      arrivals.flatMap((a) => [a.visit, a.order].flatMap((x) => (x ? [x._id.toString()] : []))),
    ),
  ]);
  return arrivals.map((arrival) => {
    const visit = arrival.visit && toDeskVisit(arrival.visit, validityDays);
    const lab = arrival.order && toDeskLab(arrival.order);
    const order = arrival.order && labOrderService.toDto(arrival.order);
    const who = visit ?? {
      name: order!.forMember?.name ?? order!.patient.name,
      phone: order!.patient.phone,
      bookedUnder: order!.forMember && order!.patient.name,
    };
    const owing = (x: { payment: string; state: string } | undefined, amount: number) =>
      x && x.payment === 'unpaid' && !['cancelled', 'missed', 'expired'].includes(x.state) ? amount : 0;
    return {
      id: (arrival.booking ?? arrival.visit ?? arrival.order)!._id.toString(),
      kind: arrival.booking ? 'combined' : visit ? 'visit' : 'lab',
      bookingNo: arrival.booking?.bookingNo ?? visit?.bookingNo ?? lab!.orderNo,
      name: who.name,
      ...(who.phone && { phone: who.phone }),
      ...(who.bookedUnder && { bookedUnder: who.bookedUnder }),
      ...overall(visit, lab),
      ...(visit && { visit }),
      ...(lab && { lab }),
      due: owing(visit, visit?.fee ?? 0) + owing(lab, lab?.total ?? 0),
      refundDue: (owed.get(visit?.id ?? '') ?? 0) + (owed.get(lab?.id ?? '') ?? 0),
      canCheckIn: Boolean(visit?.canCheckIn || (lab?.canCheckIn && !lab.early)),
    };
  });
}

/** Everyone the branch may see today: `searching` adds lab orders of other days that stand alone. */
export async function arrivalsAt(
  branchId: string,
  { searching }: { searching: boolean },
): Promise<Arrival[]> {
  const today = hospitalToday();
  const [visits, labsToday, labsOpen] = await Promise.all([
    appointmentService.deskDay(branchId),
    labOrderService.branchDay(branchId, today, { cancelled: true }),
    labOrderService.openAt(branchId, { combined: !searching }),
  ]);
  // One checked in early is in both.
  const orders = [...new Map([...labsToday, ...labsOpen].map((o) => [o._id.toString(), o])).values()];
  const groupIds = [...visits, ...orders].flatMap((x) => x.combinedBookingId ?? []);
  const groups = new Map(
    (await bookingService.byIds([...new Map(groupIds.map((id) => [id.toString(), id])).values()])).map(
      (g) => [g.booking._id.toString(), g],
    ),
  );
  const groupOf = (x: { combinedBookingId?: Types.ObjectId }) =>
    groups.get(x.combinedBookingId?.toString() ?? '');
  return [
    ...groups.values(),
    ...visits.filter((v) => !groupOf(v)).map((visit) => ({ visit })),
    ...orders.filter((o) => !groupOf(o)).map((order) => ({ order })),
  ];
}

/** On the day's list: something is for today, or one part is done and the other still to come. */
export const onTodaysList = (a: DeskArrivalDto, today = hospitalToday()) =>
  a.visit?.date === today || a.lab?.date === today || a.lab?.ticketNo !== undefined || a.partlyDone;

/** By the id of the booking, the visit or the lab order; another branch's doesn't exist for the desk. */
export async function findArrival(branchId: string, id: string): Promise<Arrival> {
  const at = (x: Appointment | LabOrder) =>
    ('_id' in x.branchId ? x.branchId._id : x.branchId).toString() === branchId;
  const booking = await bookingService.findFor(id);
  if (booking) {
    if (at(booking.visit)) return booking;
    throw AppError.notFound('Booking not found');
  }
  const visit = (await appointmentService.getRecords([id])).get(id);
  // Video consultations and home visits are not the front desk's.
  if (visit && (visit.mode ?? 'in_person') === 'in_person' && at(visit)) return { visit };
  const order = (await labOrderService.getRecords([id])).get(id);
  if (order && at(order)) return { order };
  throw AppError.notFound('Booking not found');
}

const digits = (value: string) => value.replace(/\D/g, '');
const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

/** "LAB-261204-7KQ2XA" → its own part, without the date that every order of that day shares. */
const ownCode = (no: string) => plain(no.split('-').at(-1)!);

/** Name, phone (4 digits or more), or any of the booking's numbers, as typed or scanned. */
export function matches(
  a: Pick<DeskArrivalDto, 'name' | 'bookedUnder' | 'phone' | 'bookingNo'> & {
    visit?: { bookingNo: string };
    lab?: { orderNo: string };
  },
  search: string,
) {
  const q = search.trim().toLowerCase();
  if ([a.name, a.bookedUnder].some((name) => name?.toLowerCase().includes(q))) return true;
  const numbers = [a.bookingNo, a.visit?.bookingNo, a.lab?.orderNo].filter((no) => no !== undefined);
  const code = plain(q);
  if (numbers.some((no) => plain(no) === code)) return true;
  const part = code.replace(/^(?:apt|lab|bk)/, '');
  if (part.length >= 4 && numbers.some((no) => ownCode(no).includes(part))) return true;
  if (!/^[+\d\s()-]+$/.test(q)) return false;
  // "+91 98765…", "098765…" and "98765…" are the same number.
  const number = digits(q).replace(/^(?:91|0)(?=\d{10}$)/, '');
  return number.length >= 4 && digits(a.phone ?? '').includes(number);
}
