import { randomInt } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { formatHospitalDate } from '../../core/time/hospital-time.js';
import { toRef } from '../../core/http/refs.js';
import { escapeRegex } from '../../infra/crud-repository.js';
import { branchService } from '../branches/index.js';
import { diagnosticTestService, type DiagnosticTest } from '../diagnostics/index.js';
import { familyService } from '../family/index.js';
import { labOrderService } from '../lab-orders/index.js';
import {
  discountFor,
  findBenefit,
  membershipService,
  registerMembershipUsage,
  type MembershipChoice,
} from '../memberships/index.js';
import { paymentService, registerPayable, retryHoldUntil } from '../payments/index.js';
import { settingsService } from '../settings/index.js';
import { activityService, toActivityDto } from './activity.service.js';
import { addressService } from './address.service.js';
import type { AddressFields } from './address.model.js';
import {
  BOOKING_STATUSES,
  HomeCollectionBookingModel,
  type BookingStatus,
  type HomeCollectionBooking,
} from './booking.model.js';
import {
  bookingDto,
  bookingDtos,
  BOOKING_POPULATE,
  cancelOpenSamples,
  CLOSED_STATUSES,
  LAB_PHASE,
  createSamples,
  expireHolds,
  loadBooking,
  loadFor,
  newBookingNo,
  oid,
  releaseSlot,
  replaceSample,
  transition,
} from './booking.store.js';
import { hospitalDateTime, hospitalToday } from './dates.js';
import { labVisitRefundOf, labVisitUntil } from './dto.js';
import {
  missedByPatient,
  PATIENT_CANCELLABLE,
  patientPolicy,
  visitFeeOf,
  VOLUNTARY_RESCHEDULE,
} from './policy.js';
import { priceBooking } from './pricing.js';
import { refundService } from './refund.service.js';
import { SampleModel, type Sample } from './sample.model.js';
import { technicianWorks } from './schedule.js';
import type { ServiceArea } from './settings.model.js';
import { homeCollectionSettingsService, type ResolvedSettings } from './settings.service.js';
import { slotService } from './slot.service.js';
import { TechnicianModel, type Technician } from './technician.model.js';
import { technicianService, toTechnicianDto } from './technician.service.js';
import { addressLine, formatSlot, notifyPatient, notifyStaffOf } from './notify.js';
import type {
  ATTENTION_FILTERS,
  CancelBookingInput,
  CreateBookingInput,
  ListBookingsQuery,
  MyBookingsQuery,
  QuoteDto,
  QuoteInput,
  RescheduleInput,
  VisitLabInput,
  ServiceabilityDto,
  SlotsQuery,
  SummaryDto,
  UpdateHomeCollectionSettingsInput,
  UpdateTechnicianInput,
} from './home-collection.validators.js';

/** Shown with every quote: what a home visit needs from the patient. */
const GENERAL_INSTRUCTIONS = [
  'Keep a government photo ID ready: the technician will verify identity before collecting.',
  'Drink water as usual unless told otherwise; water does not break a fast.',
  'Take regular medicines after the sample is collected unless your doctor advises otherwise.',
  'Wear loose sleeves for blood collection, and keep earlier reports handy if you have them.',
];

/** Visit stages the admin may still call off (samples are not at the lab yet). */
const ADMIN_CANCELLABLE: BookingStatus[] = [
  'pending_payment',
  'confirmed',
  'approved',
  'assigned',
  'on_the_way',
  'reached',
  'reschedule_required',
  'collection_failed',
];
const ADMIN_RESCHEDULABLE: BookingStatus[] = [
  'confirmed',
  'approved',
  'assigned',
  'on_the_way',
  'reschedule_required',
  'collection_failed',
  'partially_collected',
  'recollection_required',
];
/** A technician is assigned only after the admin approves the booking. */
const ASSIGNABLE: BookingStatus[] = ['approved', 'assigned', 'on_the_way'];
const REJECTABLE: BookingStatus[] = ['pending_payment', 'confirmed', 'approved', 'reschedule_required'];

const ACTIVE_FOR_PATIENT = BOOKING_STATUSES.filter((s) => !CLOSED_STATUSES.includes(s));

const refId = (r: unknown) =>
  typeof r === 'object' && r !== null && '_id' in r ? String((r as { _id: unknown })._id) : String(r);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function serviceArea(settings: ResolvedSettings, pincode: string): Promise<ServiceArea> {
  if (!settings.enabled) throw AppError.badRequest('Home sample collection is not available right now');
  const area = settings.areas.find((a) => a.pincode === pincode && a.isActive);
  if (!area) {
    throw AppError.badRequest(
      `Sorry, we don't collect samples at PIN code ${pincode} yet. You can book a visit to the hospital instead.`,
    );
  }
  return area;
}

async function toRefOfBranch(branchId: Types.ObjectId) {
  const branch = await branchService.getById(branchId.toString()).catch(() => null);
  return toRef(branch ? { _id: branchId, name: branch.name } : branchId);
}

/** Membership benefits belong to the account holder: a family member's tests are full price. */
async function priceFor(
  settings: ResolvedSettings,
  area: ServiceArea,
  tests: DiagnosticTest[],
  patientId: string,
  forFamily: boolean,
  choice?: MembershipChoice,
) {
  const subtotal = tests.reduce((sum, t) => sum + t.price, 0);
  const membership = await membershipService.forBooking(patientId, { forFamily, choice });
  const discount = discountFor(subtotal, findBenefit(membership?.benefits, 'diagnostics_discount'));
  return {
    pricing: priceBooking({
      subtotal,
      discount,
      baseCharge: settings.collectionCharge,
      extraCharge: area.extraCharge,
      freeAbove: settings.freeCollectionAbove,
      taxPercent: settings.taxPercent,
    }),
    membershipId: discount > 0 ? membership?._id : undefined,
  };
}

const toItem = (t: DiagnosticTest) => ({
  testId: t._id,
  name: t.name,
  code: t.code,
  category: t.category,
  sampleType: t.sampleType?.trim() || 'Blood',
  ...(t.preparation && { preparation: t.preparation }),
  ...(t.fastingHours && { fastingHours: t.fastingHours }),
  turnaroundHours: t.turnaroundHours,
  price: t.price,
  ...(t.isPackage && t.includes?.length && { includes: t.includes }),
});

async function getDtoFor(id: string, actor: AuthUser, { timeline = true } = {}) {
  const { booking, view } = await loadFor(id, actor);
  return bookingDto(booking, view, { timeline });
}

/** Everything that ends a booking early: frees the slot and technician, voids pending samples. */
async function closeBooking(
  b: HomeCollectionBooking,
  status: 'cancelled' | 'rejected',
  input: { reason: string; by: 'patient' | 'admin'; refund: number; actor: AuthUser },
) {
  const updated = await transition(b._id, [b.status], {
    $set: {
      status,
      holdsSlot: false,
      holdsTechnician: false,
      cancellation: { reason: input.reason, by: input.by, at: new Date() },
    },
    $unset: { holdExpiresAt: 1 },
  });
  await releaseSlot(b);
  await cancelOpenSamples(b._id);
  await activityService.log({
    bookingId: b._id,
    action: status,
    fromStatus: b.status,
    toStatus: status,
    actor: input.actor,
    note: input.reason,
    visibleToPatient: true,
  });
  if (input.refund > 0) {
    await refundService.request(b._id, input.refund, `Booking ${status}: ${input.reason}`, input.actor);
  }
  await notifyPatient(b, status === 'cancelled' ? 'booking_cancelled' : 'booking_rejected', {
    reason: input.refund > 0 ? `₹${input.refund} will be refunded.` : input.reason,
  });
  // Staff only heard of it once it was confirmed (not an unpaid hold the patient dropped).
  if (status === 'cancelled' && input.by === 'patient' && b.status !== 'pending_payment')
    await notifyStaffOf(b, 'cancelled');
  return updated;
}

/**
 * Frees a technician's upcoming visits that they can no longer do (on leave, off duty, moved
 * branch, switched off). Those bookings go back to "approved" for the admin to reassign.
 */
async function releaseUnworkable(tech: Technician, reason: string) {
  const upcoming = await HomeCollectionBookingModel.find({
    technicianId: tech._id,
    holdsTechnician: true,
    status: 'assigned',
    date: { $gte: hospitalToday() },
  })
    .lean<HomeCollectionBooking[]>()
    .exec();
  let released = 0;
  for (const b of upcoming) {
    const stillOk =
      tech.isActive &&
      refId(tech.branchId) === refId(b.branchId) &&
      technicianWorks(tech, b.date, { start: b.slotStart, end: b.slotEnd });
    if (stillOk) continue;
    const updated = await HomeCollectionBookingModel.findOneAndUpdate(
      { _id: b._id, status: 'assigned', technicianId: tech._id },
      { $set: { status: 'approved', holdsTechnician: false }, $unset: { technicianId: 1, assignedAt: 1 } },
    ).exec();
    if (!updated) continue;
    released += 1;
    await activityService.log({
      bookingId: b._id,
      action: 'technician_unassigned',
      fromStatus: 'assigned',
      toStatus: 'approved',
      note: `${tech.name} is not available (${reason}); a new technician is needed`,
    });
  }
  return released;
}

/**
 * A lab booking moved from a home visit expired unused, or was cancelled: that share of the money
 * still held with this booking goes back.
 */
labOrderService.onHomeCollectionRefund(async (order, percent, reason) => {
  const b = order.fromHomeCollection
    ? await HomeCollectionBookingModel.findById(order.fromHomeCollection.id)
        .lean<HomeCollectionBooking>()
        .exec()
    : null;
  if (!b) return 0;
  // Cancelling keeps the same fee as cancelling the home visit itself would (see patientPolicy).
  const kept = order.status === 'cancelled' && missedByPatient(b) ? visitFeeOf(b.pricing) : 0;
  const amount = Math.floor((Math.max(b.paidAmount - b.refundedAmount - kept, 0) * percent) / 100);
  if (amount <= 0) return 0;
  await refundService.request(b._id, amount, reason);
  return amount;
});

registerMembershipUsage('home_collection', async (membershipId) => {
  const [row] = await HomeCollectionBookingModel.aggregate<{ count: number; saved: number }>([
    { $match: { membershipId, status: { $nin: ['pending_payment', 'cancelled', 'rejected'] } } },
    { $group: { _id: null, count: { $sum: 1 }, saved: { $sum: '$pricing.discount' } } },
  ]).exec();
  return { label: 'Home sample collections', count: row?.count ?? 0, saved: row?.saved ?? 0 };
});

registerPayable('home_collection', {
  async describe(id) {
    const b = await HomeCollectionBookingModel.findById(id).lean<HomeCollectionBooking>().exec();
    if (!b) return null;
    const pending = b.status === 'pending_payment';
    // Its wait for the payment is over, though not yet marked expired.
    const holdOver = pending && (!b.holdExpiresAt || b.holdExpiresAt <= new Date());
    const released = b.paymentStatus === 'unpaid' && (b.status === 'expired' || holdOver);
    const reason =
      b.status === 'cancelled' || b.status === 'rejected'
        ? 'This booking was cancelled'
        : released
          ? 'The time to pay for this booking has passed. Please book again.'
          : b.status === 'moved_to_lab'
            ? 'These tests moved to a hospital lab visit: pay for them at the lab'
            : b.paymentStatus !== 'unpaid'
              ? 'This booking is already paid'
              : undefined;
    return {
      patientId: b.patientId.toString(),
      branchId: b.branchId.toString(),
      ...(b.forPerson && { memberId: b.forPerson.memberId.toString() }),
      amount: b.pricing.total,
      description: `Home collection ${b.bookingNo} · ${plural(b.items.length, 'test')}${b.forPerson ? ` · for ${b.forPerson.name}` : ''}`,
      ...(['cancelled', 'rejected', 'expired'].includes(b.status) && { cancelled: true }),
      ...(pending && !holdOver && b.holdExpiresAt && { holdUntil: b.holdExpiresAt }),
      ...(released && { released: true }),
      ...(reason && { notPayableReason: reason }),
    };
  },

  async shortenHold(id, until) {
    await HomeCollectionBookingModel.updateOne(
      { _id: id, status: 'pending_payment', paymentStatus: 'unpaid' },
      { $min: { holdExpiresAt: until } },
    ).exec();
  },

  /** Refused: the visit time is let go sooner, leaving a moment to try again. */
  async markFailed(id) {
    await HomeCollectionBookingModel.updateOne(
      { _id: id, status: 'pending_payment', paymentStatus: 'unpaid' },
      { $min: { holdExpiresAt: retryHoldUntil() } },
    ).exec();
  },

  async invoice(id) {
    const b = await HomeCollectionBookingModel.findById(id).lean<HomeCollectionBooking>().exec();
    if (!b) return null;
    const { pricing } = b;
    return {
      billTo: { name: b.patientDetails.name, phone: b.patientDetails.phone, address: addressLine(b.address) },
      facts: [
        ['Booking no.', b.bookingNo],
        [
          'Collection',
          `${formatHospitalDate(new Date(`${b.date}T06:30:00Z`))}, ${formatSlot(b.slotStart, b.slotEnd)}`,
        ],
      ],
      items: b.items.map((i) => ({
        description: i.name,
        detail: `${i.code} · ${i.sampleType}`,
        amount: i.price,
      })),
      adjustments: [
        ...(pricing.discount ? [{ label: 'Discount', amount: -pricing.discount }] : []),
        ...(pricing.collectionCharge
          ? [{ label: 'Home collection charge', amount: pricing.collectionCharge }]
          : []),
        ...(pricing.tax ? [{ label: `Tax (${pricing.taxPercent}%)`, amount: pricing.tax }] : []),
      ],
    };
  },

  /**
   * Runs on every confirmation (checkout verify, webhook, counter). Idempotent: only an unpaid
   * booking moves to paid. A payment that arrives after the booking expired or was cancelled is
   * never lost: the booking is revived if its slot is still free, else the patient is asked to
   * pick a new time, and a cancelled booking's money is refunded.
   */
  async markPaid(id) {
    const payment = await paymentService.findPaid('home_collection', id);
    const paid = await HomeCollectionBookingModel.findOneAndUpdate(
      { _id: id, paymentStatus: 'unpaid' },
      { paymentStatus: 'paid', paidAmount: payment?.amount ?? 0 },
      { returnDocument: 'after' },
    )
      .lean<HomeCollectionBooking>()
      .exec();
    if (!paid) return;
    await activityService.log({
      bookingId: paid._id,
      action: 'payment_received',
      note: `₹${paid.paidAmount} via ${payment?.method === 'online' ? 'online payment' : (payment?.method ?? 'payment')}`,
      visibleToPatient: true,
    });

    if (paid.status === 'pending_payment') {
      const confirmed = await HomeCollectionBookingModel.findOneAndUpdate(
        { _id: id, status: 'pending_payment' },
        { $set: { status: 'confirmed' }, $unset: { holdExpiresAt: 1 } },
      ).exec();
      if (confirmed) {
        await activityService.log({
          bookingId: paid._id,
          action: 'confirmed',
          fromStatus: 'pending_payment',
          toStatus: 'confirmed',
          visibleToPatient: true,
        });
        await notifyPatient(paid, 'booking_confirmed');
        return;
      }
    }
    if (paid.status === 'expired') {
      await bookingService.reviveAfterLatePayment(paid);
      return;
    }
    if (paid.status === 'cancelled' || paid.status === 'rejected') {
      await refundService.request(paid._id, paid.paidAmount, 'Payment received after the booking was closed');
      return;
    }
    await notifyPatient(paid, 'payment_received', { amount: String(paid.paidAmount) });
  },
});

export const bookingService = {
  // ─── Patient: before booking ──────────────────────────────────────────────

  async serviceability(pincode: string): Promise<ServiceabilityDto> {
    const settings = await homeCollectionSettingsService.get();
    const area = settings.enabled
      ? settings.areas.find((a) => a.pincode === pincode && a.isActive)
      : undefined;
    if (!area) {
      return {
        pincode,
        serviceable: false,
        message: settings.enabled
          ? `We don't collect samples at ${pincode} yet. Book a hospital visit instead.`
          : 'Home sample collection is paused right now.',
      };
    }
    const branch = await toRefOfBranch(area.branchId);
    return {
      pincode,
      serviceable: true,
      area: area.area,
      city: area.city,
      branch,
      collectionCharge: settings.collectionCharge + area.extraCharge,
    };
  },

  async slots({ date, pincode, branchId }: SlotsQuery, actor?: AuthUser) {
    await expireHolds();
    const settings = await homeCollectionSettingsService.get();
    // The route is public: the staff view (any branch, who is on duty) needs the permission.
    const staff = Boolean(actor && hasPermissions(actor, ['home_collection.view']));
    const branch = pincode ? (await serviceArea(settings, pincode)).branchId.toString() : branchId!;
    if (!pincode && !staff) throw AppError.badRequest('Give a PIN code');
    return slotService.day(settings, branch, date, { staff });
  },

  async quote(
    { testIds, pincode, familyMemberId, membership }: QuoteInput,
    actor: AuthUser,
  ): Promise<QuoteDto> {
    const settings = await homeCollectionSettingsService.get();
    const area = await serviceArea(settings, pincode);
    const tests = await diagnosticTestService.homeCollectable(testIds, area.branchId.toString());
    if (familyMemberId) await familyService.forPerson(actor.id, familyMemberId);
    const { pricing } = await priceFor(settings, area, tests, actor.id, Boolean(familyMemberId), membership);
    const items = tests.map(toItem);
    return {
      items: items.map((i) => ({ ...i, testId: i.testId.toString() })),
      pricing,
      fastingHours: Math.max(0, ...tests.map((t) => t.fastingHours ?? 0)),
      preparation: tests
        .filter((t) => t.preparation || t.fastingHours)
        .map((t) => ({
          test: t.name,
          instruction: [
            t.fastingHours ? `Fast for ${t.fastingHours} hours before the sample.` : '',
            t.preparation ?? '',
          ]
            .filter(Boolean)
            .join(' '),
        })),
      generalInstructions: GENERAL_INSTRUCTIONS,
      area: area.area,
      branch: await toRefOfBranch(area.branchId),
    };
  },

  // ─── Patient: booking ─────────────────────────────────────────────────────

  async create(input: CreateBookingInput, actor: AuthUser) {
    // A retried request (double tap, flaky network) gets the booking it already made.
    const existing = await HomeCollectionBookingModel.findOne({
      patientId: actor.id,
      idempotencyKey: input.idempotencyKey,
    }).exec();
    if (existing) return getDtoFor(existing._id.toString(), actor);

    await expireHolds();
    const settings = await homeCollectionSettingsService.get();
    const saved = input.addressId ? await addressService.getOwn(actor.id, input.addressId) : undefined;
    const address: AddressFields = saved
      ? {
          label: saved.label,
          houseNo: saved.houseNo,
          street: saved.street,
          locality: saved.locality,
          city: saved.city,
          ...(saved.state && { state: saved.state }),
          pincode: saved.pincode,
          ...(saved.landmark && { landmark: saved.landmark }),
        }
      : input.address!;
    const area = await serviceArea(settings, address.pincode);
    const branchId = area.branchId.toString();
    const tests = await diagnosticTestService.homeCollectable(input.testIds, branchId);

    if (input.paymentMode === 'online' && !settings.allowOnlinePayment)
      throw AppError.badRequest('Online payment is not available for home collection');
    if (input.paymentMode === 'cash_on_collection' && !settings.allowCashOnCollection)
      throw AppError.badRequest('Please pay online: payment on collection is not available');
    if (input.paymentMode === 'online' && !paymentService.config().onlineEnabled)
      throw AppError.badRequest('Online payment is not available right now. Choose pay on collection.');

    const forPerson = input.familyMemberId
      ? await familyService.forPerson(actor.id, input.familyMemberId)
      : undefined;
    // Say "you already have one" rather than "full" when the full window is full because of them.
    // (The unique index still decides races.)
    const startsAt = hospitalDateTime(input.date, input.slotStart);
    const personKey = forPerson ? forPerson.memberId.toString() : 'self';
    if (
      await HomeCollectionBookingModel.exists({ patientId: actor.id, personKey, startsAt, holdsSlot: true })
    ) {
      throw AppError.conflict(
        `${forPerson ? forPerson.name : 'You'} already ${forPerson ? 'has' : 'have'} a home collection booked at this time.`,
      );
    }
    const slot = await slotService.assertBookable(settings, branchId, input.date, input.slotStart);
    const { pricing, membershipId } = await priceFor(
      settings,
      area,
      tests,
      actor.id,
      Boolean(forPerson),
      input.membership,
    );

    if (!(await slotService.reserve(branchId, input.date, input.slotStart, slot.capacity))) {
      throw AppError.conflict('Someone just took the last place in this time slot. Please pick another.');
    }

    const free = pricing.total === 0;
    const online = input.paymentMode === 'online' && !free;
    const now = new Date();
    let booking: HomeCollectionBooking;
    try {
      const doc = await HomeCollectionBookingModel.create({
        bookingNo: newBookingNo(hospitalToday()),
        idempotencyKey: input.idempotencyKey,
        patientId: actor.id,
        ...(forPerson && { forPerson }),
        personKey: forPerson ? forPerson.memberId.toString() : 'self',
        patientDetails: input.patientDetails,
        ...(input.intake && { intake: input.intake }),
        address: { ...address, ...(saved && { addressId: saved._id }) },
        areaName: area.area,
        branchId,
        items: tests.map(toItem),
        pricing,
        ...(membershipId && { membershipId }),
        date: input.date,
        slotStart: slot.start,
        slotEnd: slot.end,
        startsAt: hospitalDateTime(input.date, slot.start),
        endsAt: hospitalDateTime(input.date, slot.end),
        holdsSlot: true,
        status: online ? 'pending_payment' : 'confirmed',
        ...(online && { holdExpiresAt: new Date(now.getTime() + settings.paymentHoldMinutes * 60_000) }),
        paymentMode: input.paymentMode,
        paymentStatus: free ? 'paid' : 'unpaid',
        // Used only if the hospital asks for it at collection (Settings): ready either way.
        collectionOtp: String(randomInt(1000, 10_000)),
        ...(input.notes && { notes: input.notes }),
      });
      booking = doc.toObject();
    } catch (err) {
      await slotService.release(branchId, input.date, input.slotStart);
      if (!isDuplicateKeyError(err)) throw err;
      const raced = await HomeCollectionBookingModel.findOne({
        patientId: actor.id,
        idempotencyKey: input.idempotencyKey,
      }).exec();
      if (raced) return getDtoFor(raced._id.toString(), actor);
      throw AppError.conflict(
        `${forPerson ? forPerson.name : 'You'} already ${forPerson ? 'has' : 'have'} a home collection booked at this time.`,
      );
    }

    await createSamples(booking._id, booking.items);
    if (input.address && input.saveAddress) {
      // Saving is a convenience: a full address book must not fail the booking.
      await addressService.create(actor.id, input.address).catch(() => undefined);
    }
    await activityService.log({
      bookingId: booking._id,
      action: 'created',
      toStatus: booking.status,
      actor,
      note: online ? `Awaiting online payment of ₹${pricing.total}` : undefined,
      visibleToPatient: true,
    });
    if (booking.status === 'confirmed') await notifyPatient(booking, 'booking_confirmed');
    return getDtoFor(booking._id.toString(), actor);
  },

  /** Account deleted: the details typed on the booking form go, the booking stays. */
  async forgetIntake(patientId: string) {
    await HomeCollectionBookingModel.updateMany(
      { patientId, intake: { $exists: true } },
      { $unset: { intake: 1 } },
    ).exec();
  },

  async listMine(patientId: string, { page, limit, view }: MyBookingsQuery) {
    await expireHolds();
    const filter = {
      patientId: new Types.ObjectId(patientId),
      ...(view === 'active' && { status: { $in: ACTIVE_FOR_PATIENT } }),
      ...(view === 'past' && { status: { $in: CLOSED_STATUSES } }),
    };
    const [items, total] = await Promise.all([
      HomeCollectionBookingModel.find(filter)
        .populate(BOOKING_POPULATE)
        .sort({ startsAt: view === 'active' ? 1 : -1, createdAt: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<HomeCollectionBooking[]>()
        .exec(),
      HomeCollectionBookingModel.countDocuments(filter).exec(),
    ]);
    return { items: await bookingDtos(items, 'patient'), meta: buildPaginationMeta({ page, limit }, total) };
  },

  getById: (id: string, actor: AuthUser) => getDtoFor(id, actor),

  async activity(id: string) {
    await loadBooking(id);
    return (await activityService.forBooking(id)).map(toActivityDto);
  },

  /** The patient gave up paying online: switch to paying the technician (if the hospital allows). */
  async payOnCollection(id: string, actor: AuthUser) {
    const { booking } = await loadFor(id, actor);
    const settings = await homeCollectionSettingsService.get();
    if (!settings.allowCashOnCollection) throw AppError.badRequest('Payment on collection is not available');
    const updated = await transition(
      booking._id,
      ['pending_payment'],
      { $set: { status: 'confirmed', paymentMode: 'cash_on_collection' }, $unset: { holdExpiresAt: 1 } },
      { paymentStatus: 'unpaid' },
    );
    await activityService.log({
      bookingId: booking._id,
      action: 'confirmed',
      fromStatus: 'pending_payment',
      toStatus: 'confirmed',
      actor,
      note: 'Will pay at collection',
      visibleToPatient: true,
    });
    await notifyPatient(updated, 'booking_confirmed');
    return bookingDto(updated, 'patient', { timeline: true });
  },

  async cancel(id: string, input: CancelBookingInput, actor: AuthUser) {
    const { booking, view } = await loadFor(id, actor);
    const reason =
      input.reason ?? (view === 'patient' ? 'Cancelled by the patient' : 'Cancelled by the hospital');
    if (view === 'patient') {
      const settings = await homeCollectionSettingsService.get();
      if (!PATIENT_CANCELLABLE.includes(booking.status)) {
        throw AppError.badRequest(
          booking.status === 'on_the_way' || booking.status === 'reached'
            ? 'The technician is already on the way. Please call the hospital to cancel.'
            : 'This booking can no longer be cancelled',
        );
      }
      const { cancelRefund } = patientPolicy(booking, settings);
      await closeBooking(booking, 'cancelled', { reason, by: 'patient', refund: cancelRefund, actor });
    } else {
      if (!ADMIN_CANCELLABLE.includes(booking.status))
        throw AppError.badRequest(
          'Samples are already with the lab: refund the tests that cannot be done instead',
        );
      const refundable = booking.paidAmount - booking.refundedAmount;
      const refund = input.refundAmount ?? refundable;
      if (refund > refundable) throw AppError.badRequest(`At most ₹${refundable} can be refunded`);
      await closeBooking(booking, 'cancelled', { reason, by: 'admin', refund, actor });
    }
    return getDtoFor(id, actor);
  },

  /**
   * Moves the visit to a new window. The new place is taken before the old one is given back,
   * so a failure leaves the booking exactly as it was.
   */
  async reschedule(id: string, input: RescheduleInput, actor: AuthUser) {
    const { booking: b, view } = await loadFor(id, actor);
    const settings = await homeCollectionSettingsService.get();
    const staff = view === 'admin';
    const voluntary = !staff && VOLUNTARY_RESCHEDULE.includes(b.status);
    if (staff) {
      if (!ADMIN_RESCHEDULABLE.includes(b.status))
        throw AppError.badRequest('This booking cannot be rescheduled now');
    } else if (!patientPolicy(b, settings).canReschedule) {
      throw AppError.badRequest(
        VOLUNTARY_RESCHEDULE.includes(b.status) && b.rescheduleCount >= settings.maxReschedules
          ? `A booking can be moved at most ${plural(settings.maxReschedules, 'time')}. Please cancel and book again.`
          : VOLUNTARY_RESCHEDULE.includes(b.status)
            ? `Bookings can be moved until ${plural(settings.rescheduleCutoffHours, 'hour')} before the visit`
            : 'This booking cannot be rescheduled now',
      );
    }
    // Never paid online (a holiday used to move those here too): a new time would confirm it unpaid.
    if (b.paymentMode === 'online' && b.paymentStatus === 'unpaid' && b.pricing.total > 0)
      throw AppError.badRequest('This booking was never paid. Please cancel it and book again.');
    if (b.holdsSlot && b.date === input.date && b.slotStart === input.slotStart)
      throw AppError.badRequest('That is the current time: pick a different one');

    const branchId = refId(b.branchId);
    const slot = await slotService.assertBookable(settings, branchId, input.date, input.slotStart, { staff });
    if (!(await slotService.reserve(branchId, input.date, input.slotStart, slot.capacity)))
      throw AppError.conflict('Someone just took the last place in this time slot. Please pick another.');

    const newVisit = ['collection_failed', 'partially_collected', 'recollection_required'].includes(b.status);
    let updated: HomeCollectionBooking;
    try {
      updated = await transition(
        b._id,
        [b.status],
        {
          $set: {
            date: input.date,
            slotStart: slot.start,
            slotEnd: slot.end,
            startsAt: hospitalDateTime(input.date, slot.start),
            endsAt: hospitalDateTime(input.date, slot.end),
            holdsSlot: true,
            holdsTechnician: false,
            status: b.status === 'confirmed' ? 'confirmed' : 'approved',
            visit: b.visit + (newVisit ? 1 : 0),
          },
          $unset: { technicianId: 1, assignedAt: 1, delay: 1, failure: 1 },
          $inc: { rescheduleCount: voluntary ? 1 : 0 },
        },
        { startsAt: b.startsAt },
      );
    } catch (err) {
      await slotService.release(branchId, input.date, input.slotStart);
      if (err instanceof AppError && err.message === 'That time is already taken') {
        throw AppError.conflict('There is already a booking for this person at that time');
      }
      throw err;
    }
    await releaseSlot(b);

    // Samples the technician couldn't take last time get fresh containers for this visit.
    if (b.status === 'partially_collected' || b.status === 'recollection_required') {
      const missed = await SampleModel.find({
        bookingId: b._id,
        status: 'not_collected',
        replacedById: { $exists: false },
      })
        .lean<Sample[]>()
        .exec();
      for (const s of missed) await replaceSample(s);
    }
    await activityService.log({
      bookingId: b._id,
      action: 'rescheduled',
      fromStatus: b.status,
      toStatus: updated.status,
      actor,
      note: `${b.date} ${b.slotStart} → ${input.date} ${slot.start}${input.reason ? `: ${input.reason}` : ''}`,
      visibleToPatient: true,
    });
    await notifyPatient(updated, 'booking_rescheduled');
    return getDtoFor(id, actor);
  },

  /**
   * A missed collection: the patient gives the sample at the branch's lab instead, on a day within
   * the lab validity days after the missed visit. The tests are already paid for with this booking,
   * so the lab visit costs nothing more (a booking to be paid on collection is paid at the lab).
   */
  async visitLab(id: string, input: VisitLabInput, actor: AuthUser) {
    const { booking: b, view } = await loadFor(id, actor);
    if (b.status !== 'collection_failed')
      throw AppError.badRequest(
        'Only a home collection that could not be done can be moved to the hospital lab',
      );
    if (b.paymentStatus !== 'paid' && b.paymentStatus !== 'unpaid')
      throw AppError.badRequest('A refund is in progress for this booking: please contact the hospital');
    const { validityDays } = await settingsService.labRules();
    const lastDay = labVisitUntil(b, validityDays)!;
    if (input.date < hospitalToday() || input.date > lastDay)
      throw AppError.badRequest(
        `Pick a day between today and ${formatHospitalDate(hospitalDateTime(lastDay, '12:00'))}`,
      );

    const order = await labOrderService.createFromHomeCollection({
      patientId: refId(b.patientId),
      ...(b.forPerson && { forPerson: b.forPerson }),
      branchId: refId(b.branchId),
      items: b.items.map((i) => ({
        testId: i.testId,
        name: i.name,
        code: i.code,
        category: i.category,
        price: i.price,
        turnaroundHours: i.turnaroundHours,
        sampleType: i.sampleType,
        ...(i.fastingHours && { fastingHours: i.fastingHours }),
        ...(i.includes?.length && { includes: i.includes }),
      })),
      discount: b.pricing.discount,
      prepaid: b.paymentStatus === 'paid',
      date: input.date,
      validUntil: lastDay,
      homeCollection: { id: b._id, bookingNo: b.bookingNo },
      bookedBy: view === 'admin' ? 'admin' : 'patient',
    });
    try {
      await transition(b._id, ['collection_failed'], {
        $set: {
          status: 'moved_to_lab',
          labOrderId: order._id,
          labOrderNo: order.orderNo,
          holdsSlot: false,
          holdsTechnician: false,
        },
        $unset: { delay: 1 },
      });
    } catch (err) {
      await labOrderService.discardFromHomeCollection(order._id);
      throw err;
    }
    await releaseSlot(b);
    await cancelOpenSamples(b._id);
    // The hospital couldn't take the sample: the home visit isn't charged.
    const feeBack = labVisitRefundOf(b);
    if (feeBack > 0)
      await refundService.request(
        b._id,
        feeBack,
        'Home-visit fee: the hospital could not collect the sample',
        actor,
      );
    await activityService.log({
      bookingId: b._id,
      action: 'moved_to_lab',
      fromStatus: b.status,
      toStatus: 'moved_to_lab',
      actor,
      note: `To be given at the hospital lab on ${formatHospitalDate(hospitalDateTime(input.date, '12:00'))} (lab order ${order.orderNo})`,
      visibleToPatient: true,
    });
    return getDtoFor(id, actor);
  },

  // ─── Admin ─────────────────────────────────────────────────────────────────

  async list({ page, limit, search, attention, date, ...filter }: ListBookingsQuery) {
    await expireHolds();
    const now = new Date();
    const attentionFilter: Record<(typeof ATTENTION_FILTERS)[number], Record<string, unknown>> = {
      needs_approval: { status: 'confirmed' },
      unassigned: { status: 'approved' },
      late: { status: { $in: ['confirmed', 'approved', 'assigned', 'on_the_way'] }, endsAt: { $lt: now } },
      failed: { status: 'collection_failed' },
      reschedule: { status: 'reschedule_required' },
      recollection: { status: { $in: ['recollection_required', 'partially_collected'] } },
      delayed_reports: { expectedReportAt: { $lt: now }, status: { $nin: CLOSED_STATUSES } },
      refunds: { paymentStatus: 'refund_pending' },
    };
    const pattern = search ? new RegExp(escapeRegex(search), 'i') : undefined;
    const query = {
      ...Object.fromEntries(
        Object.entries(filter)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, k.endsWith('Id') ? new Types.ObjectId(v) : v]),
      ),
      ...(date && { date }),
      ...(attention && attentionFilter[attention]),
      ...(pattern && {
        $or: [
          { bookingNo: pattern },
          { 'patientDetails.name': pattern },
          { 'patientDetails.phone': pattern },
        ],
      }),
    };
    const [items, total] = await Promise.all([
      HomeCollectionBookingModel.find(query)
        .populate(BOOKING_POPULATE)
        .sort(date || attention ? { startsAt: 1 } : { createdAt: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<HomeCollectionBooking[]>()
        .exec(),
      HomeCollectionBookingModel.countDocuments(query).exec(),
    ]);
    return { items: await bookingDtos(items, 'admin'), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async summary(): Promise<SummaryDto> {
    await expireHolds();
    const now = new Date();
    const today = hospitalToday();
    const [byStatusRows, late, delayed, refunds, todayCount] = await Promise.all([
      HomeCollectionBookingModel.aggregate<{ _id: BookingStatus; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).exec(),
      HomeCollectionBookingModel.countDocuments({
        status: { $in: ['confirmed', 'approved', 'assigned', 'on_the_way'] },
        endsAt: { $lt: now },
      }).exec(),
      HomeCollectionBookingModel.countDocuments({
        expectedReportAt: { $lt: now },
        status: { $nin: CLOSED_STATUSES },
      }).exec(),
      HomeCollectionBookingModel.countDocuments({ paymentStatus: 'refund_pending' }).exec(),
      HomeCollectionBookingModel.countDocuments({
        date: today,
        status: { $nin: ['cancelled', 'rejected', 'expired'] },
      }).exec(),
    ]);
    const byStatus = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0])) as Record<BookingStatus, number>;
    for (const row of byStatusRows) byStatus[row._id] = row.count;
    return {
      byStatus,
      attention: {
        needs_approval: byStatus.confirmed,
        unassigned: byStatus.approved,
        late,
        failed: byStatus.collection_failed,
        reschedule: byStatus.reschedule_required,
        recollection: byStatus.recollection_required + byStatus.partially_collected,
        delayed_reports: delayed,
        refunds,
      },
      today: todayCount,
    };
  },

  async approve(id: string, actor: AuthUser) {
    const b = await loadBooking(id);
    const updated = await transition(b._id, ['confirmed'], { status: 'approved' });
    await activityService.log({
      bookingId: b._id,
      action: 'approved',
      fromStatus: 'confirmed',
      toStatus: 'approved',
      actor,
      visibleToPatient: true,
    });
    await notifyPatient(updated, 'booking_approved');
    return bookingDto(updated, 'admin', { timeline: true });
  },

  async reject(id: string, reason: string, actor: AuthUser) {
    const b = await loadBooking(id);
    if (!REJECTABLE.includes(b.status))
      throw AppError.badRequest('Only bookings not yet assigned can be declined');
    await closeBooking(b, 'rejected', {
      reason,
      by: 'admin',
      refund: b.paidAmount - b.refundedAmount,
      actor,
    });
    return getDtoFor(id, actor);
  },

  /** Technicians at the booking's branch, and whether each can take it. */
  async technicianOptions(id: string) {
    const b = await loadBooking(id);
    const techs = await TechnicianModel.find({ branchId: refId(b.branchId) })
      .sort({ name: 1 })
      .lean<Technician[]>()
      .exec();
    const sameDay = await HomeCollectionBookingModel.find({
      technicianId: { $in: techs.map((t) => t._id) },
      date: b.date,
      holdsTechnician: true,
    })
      .select('technicianId startsAt')
      .lean<Pick<HomeCollectionBooking, '_id' | 'technicianId' | 'startsAt'>[]>()
      .exec();
    const slot = { start: b.slotStart, end: b.slotEnd };
    return techs.map((t) => {
      const theirs = sameDay.filter((x) => x.technicianId?.toString() === t._id.toString());
      const busy = theirs.some(
        (x) => x.startsAt.getTime() === b.startsAt.getTime() && x._id.toString() !== b._id.toString(),
      );
      const reason = !t.isActive
        ? 'Inactive'
        : t.leaves.some((l) => l.date === b.date)
          ? 'On leave'
          : !technicianWorks(t, b.date, slot)
            ? 'Not on duty at this time'
            : busy
              ? 'Has another collection at this time'
              : undefined;
      return {
        id: t._id.toString(),
        name: t.name,
        employeeCode: t.employeeCode,
        available: !reason,
        ...(reason && { reason }),
        bookingsThatDay: theirs.length,
      };
    });
  },

  /** Assigns (or reassigns) a technician. One technician can't be in two homes in one window. */
  async assign(id: string, technicianId: string, actor: AuthUser) {
    const b = await loadBooking(id);
    if (b.status === 'confirmed')
      throw AppError.badRequest('Approve the booking before assigning a technician');
    const tech = await technicianService.getRaw(technicianId);
    if (!tech.isActive) throw AppError.badRequest(`${tech.name} is not active`);
    if (refId(tech.branchId) !== refId(b.branchId))
      throw AppError.badRequest(`${tech.name} works at another branch`);
    if (!technicianWorks(tech, b.date, { start: b.slotStart, end: b.slotEnd }))
      throw AppError.badRequest(`${tech.name} is not on duty then (or on leave)`);
    const previous = b.technicianId ? refId(b.technicianId) : undefined;
    if (previous === technicianId && b.holdsTechnician) return bookingDto(b, 'admin', { timeline: true });

    let updated: HomeCollectionBooking;
    try {
      updated = await transition(
        b._id,
        ASSIGNABLE,
        {
          $set: { technicianId: tech._id, holdsTechnician: true, status: 'assigned', assignedAt: new Date() },
          $unset: { delay: 1 },
        },
        previous ? { technicianId: oid(previous) } : { technicianId: { $exists: false } },
      );
    } catch (err) {
      if (err instanceof AppError && err.message === 'That time is already taken')
        throw AppError.conflict(`${tech.name} already has a collection at this time`);
      throw err;
    }
    await activityService.log({
      bookingId: b._id,
      action: previous ? 'technician_reassigned' : 'technician_assigned',
      fromStatus: b.status,
      toStatus: 'assigned',
      actor,
      note: `Technician: ${tech.name} (${tech.employeeCode})`,
      visibleToPatient: true,
    });
    await notifyPatient(updated, 'technician_assigned', {
      technicianName: tech.name,
      technicianPhone: tech.phone,
    });
    return bookingDto(updated, 'admin', { timeline: true });
  },

  /** Admin: partial refund (e.g. a test that could not be done). */
  async refund(id: string, amount: number, reason: string, actor: AuthUser) {
    const b = await loadBooking(id);
    await refundService.request(b._id, amount, reason, actor);
    return getDtoFor(id, actor);
  },

  /**
   * A payment that settled after the booking's hold expired. If the window still has room the
   * booking simply goes ahead; otherwise the patient is asked to choose a new time (or cancel
   * for a full refund). The money is never silently kept against nothing.
   */
  async reviveAfterLatePayment(b: HomeCollectionBooking) {
    const settings = await homeCollectionSettingsService.get();
    const branchId = refId(b.branchId);
    let revived = false;
    const day = await slotService.day(settings, branchId, b.date, { staff: true });
    const slot = day.slots.find((s) => s.start === b.slotStart);
    if (slot?.bookable && (await slotService.reserve(branchId, b.date, b.slotStart, slot.capacity))) {
      try {
        revived = Boolean(
          await HomeCollectionBookingModel.findOneAndUpdate(
            { _id: b._id, status: 'expired' },
            { $set: { status: 'confirmed', holdsSlot: true }, $unset: { cancellation: 1 } },
          ).exec(),
        );
      } catch (err) {
        if (!isDuplicateKeyError(err)) throw err;
      }
      if (!revived) await slotService.release(branchId, b.date, b.slotStart);
    }
    if (revived) {
      await SampleModel.updateMany(
        { bookingId: b._id, status: 'cancelled' },
        { status: 'pending_collection' },
      ).exec();
      await activityService.log({
        bookingId: b._id,
        action: 'confirmed',
        fromStatus: 'expired',
        toStatus: 'confirmed',
        note: 'Payment arrived after the hold expired; the slot was still free',
        visibleToPatient: true,
      });
      await notifyPatient(b, 'booking_confirmed');
      return;
    }
    await HomeCollectionBookingModel.updateOne(
      { _id: b._id, status: 'expired' },
      { $set: { status: 'reschedule_required' }, $unset: { cancellation: 1 } },
    ).exec();
    await SampleModel.updateMany(
      { bookingId: b._id, status: 'cancelled' },
      { status: 'pending_collection' },
    ).exec();
    await activityService.log({
      bookingId: b._id,
      action: 'reschedule_required',
      fromStatus: 'expired',
      toStatus: 'reschedule_required',
      note: 'Payment arrived after the slot was released and it is now full: please pick a new time',
      visibleToPatient: true,
    });
    await notifyPatient(b, 'reschedule_required', {
      reason: 'your slot was taken while the payment was pending',
    });
    await notifyStaffOf(b, 'slot_lost').catch(() => undefined);
  },

  /**
   * Saves settings. Bookings on a newly added holiday can't go ahead: they are moved to
   * "reschedule required" (slot and technician released) and the patient is told. One still waiting for
   * its online payment is cancelled instead: moved, it would be confirmed without ever being paid (a
   * payment already on its way is refunded).
   */
  async updateSettings(input: UpdateHomeCollectionSettingsInput, actor: AuthUser) {
    const { before, after } = await homeCollectionSettingsService.update(input);
    const known = new Set(before.holidays.map((h) => h.date));
    const added = after.holidays.filter((h) => !known.has(h.date) && h.date >= hospitalToday());
    let moved = 0;
    for (const holiday of added) {
      const affected = await HomeCollectionBookingModel.find({
        date: holiday.date,
        status: { $in: ['pending_payment', 'confirmed', 'approved', 'assigned'] },
      })
        .sort({ createdAt: 1 })
        .lean<HomeCollectionBooking[]>()
        .exec();
      for (const b of affected) {
        const reason = `hospital holiday${holiday.reason ? ` (${holiday.reason})` : ''}`;
        if (b.status === 'pending_payment') {
          await closeBooking(b, 'cancelled', {
            reason: `The collection day became a ${reason}: please book another day`,
            by: 'admin',
            refund: 0,
            actor,
          }).catch((err: unknown) => {
            // Paid or let go at that very moment: it is no longer waiting.
            if (!(err instanceof AppError)) throw err;
          });
          continue;
        }
        const updated = await HomeCollectionBookingModel.findOneAndUpdate(
          { _id: b._id, status: b.status },
          {
            $set: { status: 'reschedule_required', holdsSlot: false, holdsTechnician: false },
            $unset: { technicianId: 1, assignedAt: 1, holdExpiresAt: 1 },
          },
        ).exec();
        if (!updated) continue;
        moved += 1;
        await releaseSlot(b);
        await activityService.log({
          bookingId: b._id,
          action: 'reschedule_required',
          fromStatus: b.status,
          toStatus: 'reschedule_required',
          actor,
          note: `The collection day became a ${reason}`,
          visibleToPatient: true,
        });
        await notifyPatient(b, 'reschedule_required', { reason });
      }
    }
    return { settings: await homeCollectionSettingsService.toDto(after), bookingsNeedingReschedule: moved };
  },

  /** Updates a technician and frees the upcoming visits they can no longer do. */
  async updateTechnician(id: string, input: UpdateTechnicianInput) {
    const { after } = await technicianService.update(id, input);
    const reason = !after.isActive ? 'switched off' : input.leaves ? 'on leave' : 'schedule changed';
    const unassignedBookings = await releaseUnworkable(after, reason);
    return { technician: toTechnicianDto(after), unassignedBookings };
  },

  /**
   * What a doctor's home visit shows about a home sample collection booked with it. Read only: the
   * two are separate records, so neither one's delay or cancellation touches the other.
   */
  async linkSummary(id: string) {
    const b = await HomeCollectionBookingModel.findById(id).lean<HomeCollectionBooking>().exec();
    if (!b) return null;
    return {
      id: b._id.toString(),
      bookingNo: b.bookingNo,
      patientId: b.patientId.toString(),
      ...(b.forPerson && { memberId: b.forPerson.memberId.toString() }),
      status: b.status,
      date: b.date,
      slotStart: b.slotStart,
      slotEnd: b.slotEnd,
      pincode: b.address.pincode,
      closed: CLOSED_STATUSES.includes(b.status),
    };
  },

  /** Joins a booking with a doctor: only one of the patient's still to come, and once. */
  async join(id: string, combinedBookingId: Types.ObjectId) {
    const res = await HomeCollectionBookingModel.updateOne(
      {
        _id: id,
        status: { $nin: [...CLOSED_STATUSES, ...LAB_PHASE] },
        combinedBookingId: { $exists: false },
      },
      { $set: { combinedBookingId } },
    ).exec();
    return res.modifiedCount === 1;
  },
  async leave(id: string, combinedBookingId: Types.ObjectId) {
    await HomeCollectionBookingModel.updateOne(
      { _id: id, combinedBookingId },
      { $unset: { combinedBookingId: 1 } },
    ).exec();
  },

  /** The patient's own booking, as a part of a combined booking. Null when it is not theirs. */
  async part(id: string, patientId?: string) {
    const b = await HomeCollectionBookingModel.findById(id).lean<HomeCollectionBooking>().exec();
    if (!b || (patientId && b.patientId.toString() !== patientId)) return null;
    return b;
  },
  async parts(ids: string[]) {
    const found = await HomeCollectionBookingModel.find({ _id: { $in: ids } })
      .lean<HomeCollectionBooking[]>()
      .exec();
    return new Map(found.map((b) => [b._id.toString(), b]));
  },

  /** For account deletion: the patient's bookings still in progress. */
  openForPatient(patientId: string) {
    return HomeCollectionBookingModel.find({ patientId, status: { $nin: CLOSED_STATUSES } })
      .lean<HomeCollectionBooking[]>()
      .exec();
  },

  /** Account deletion: unpaid bookings not yet underway are simply cancelled. */
  async cancelForDeletedAccount(b: HomeCollectionBooking, actor: AuthUser) {
    await closeBooking(b, 'cancelled', {
      reason: 'Account deleted by the patient',
      by: 'patient',
      refund: 0,
      actor,
    });
  },
};
