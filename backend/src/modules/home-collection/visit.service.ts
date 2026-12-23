import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { paymentService } from '../payments/index.js';
import { activityService } from './activity.service.js';
import {
  HomeCollectionBookingModel,
  type BookingStatus,
  type FailureReason,
  type HomeCollectionBooking,
} from './booking.model.js';
import {
  bookingDto,
  BOOKING_POPULATE,
  LAB_PHASE,
  loadBooking,
  syncLabStatus,
  transition,
} from './booking.store.js';
import type {
  CollectInput,
  DelayInput,
  FailVisitInput,
  HandoverInput,
  VisitStatusInput,
} from './home-collection.validators.js';
import { notifyPatient } from './notify.js';
import { SampleModel, type Sample } from './sample.model.js';
import { homeCollectionSettingsService } from './settings.service.js';

export const FAILURE_LABEL: Record<FailureReason, string> = {
  patient_unavailable: 'patient not available',
  incorrect_address: 'address could not be found',
  patient_refused: 'collection was declined',
  fasting_not_followed: 'fasting instructions were not followed',
  collection_unsuccessful: 'the sample could not be drawn',
  other: 'other reasons',
};

/** The visit's progress, in order: an update for a stage already passed is a stale retry. */
const VISIT_ORDER: BookingStatus[] = ['assigned', 'on_the_way', 'reached'];
const AFTER_VISIT: BookingStatus[] = [...LAB_PHASE, 'collection_failed'];

/** The technician assigned to a booking (populated by BOOKING_POPULATE). */
function technicianOf(b: HomeCollectionBooking) {
  const t = b.technicianId as unknown as { name?: string; phone?: string } | undefined;
  return { name: t?.name ?? 'The technician', phone: t?.phone ?? '' };
}

/** Already applied (same event id): reply with the booking as it is now. */
async function alreadyApplied(b: HomeCollectionBooking, clientEventId: string) {
  return (await activityService.seen(b._id.toString(), clientEventId)) ? bookingDto(b, 'admin') : null;
}

const occurred = (at?: string) => (at ? new Date(at) : undefined);

export const visitService = {
  /**
   * Admin records the visit's progress: on the way / reached. Safe to send twice (same event id),
   * and a stage already passed changes nothing.
   */
  async updateStatus(id: string, input: VisitStatusInput, actor: AuthUser) {
    const b = await loadBooking(id);
    const repeat = await alreadyApplied(b, input.clientEventId);
    if (repeat) return repeat;
    const target = VISIT_ORDER.indexOf(input.status);
    const current = VISIT_ORDER.indexOf(b.status);
    if (current >= target || AFTER_VISIT.includes(b.status))
      return bookingDto(b, 'admin', { timeline: true });
    if (current === -1) throw AppError.badRequest('This visit is not active');

    const updated = await transition(b._id, VISIT_ORDER.slice(0, target), {
      $set: { status: input.status },
      ...(input.status === 'reached' && { $unset: { delay: 1 } }),
    });
    await activityService.log({
      bookingId: b._id,
      action: input.status,
      fromStatus: b.status,
      toStatus: input.status,
      actor,
      note: technicianOf(b).name,
      clientEventId: input.clientEventId,
      occurredAt: occurred(input.occurredAt),
      visibleToPatient: true,
    });
    const tech = technicianOf(b);
    await notifyPatient(
      updated,
      input.status === 'on_the_way' ? 'technician_on_the_way' : 'technician_reached',
      {
        technicianName: tech.name,
        technicianPhone: tech.phone,
      },
    );
    return bookingDto(updated, 'admin', { timeline: true });
  },

  /** Running late: the patient is told the new arrival estimate. */
  async delay(id: string, input: DelayInput, actor: AuthUser) {
    const b = await loadBooking(id);
    const repeat = await alreadyApplied(b, input.clientEventId);
    if (repeat) return repeat;
    const updated = await transition(b._id, ['assigned', 'on_the_way'], {
      delay: { etaMinutes: input.etaMinutes, ...(input.note && { note: input.note }), at: new Date() },
    });
    await activityService.log({
      bookingId: b._id,
      action: 'delayed',
      actor,
      clientEventId: input.clientEventId,
      note: `About ${input.etaMinutes} min late${input.note ? `: ${input.note}` : ''}`,
      visibleToPatient: true,
    });
    const tech = technicianOf(b);
    await notifyPatient(updated, 'technician_delayed', {
      technicianName: tech.name,
      etaMinutes: String(input.etaMinutes),
      reason: input.note ?? '',
    });
    return bookingDto(updated, 'admin', { timeline: true });
  },

  /**
   * Samples taken (all or some). Identity must be verified, every sample labelled, and fasting
   * followed for the tests that need it; otherwise the visit should be marked unsuccessful.
   * Cash-on-collection money taken at the door is recorded as a payment in the same step.
   */
  async collect(id: string, input: CollectInput, actor: AuthUser) {
    const b = await loadBooking(id);
    const repeat = await alreadyApplied(b, input.clientEventId);
    if (repeat) return repeat;
    if (b.status !== 'reached' && b.status !== 'on_the_way')
      throw AppError.badRequest('Mark the technician as on the way or reached first');
    // The hospital asks for the code shown in the patient's app (older bookings have none).
    if ((await homeCollectionSettingsService.get()).collectionOtp && b.collectionOtp) {
      if (!input.otp) throw AppError.badRequest('Ask the patient for the 4-digit code shown in their app');
      if (input.otp !== b.collectionOtp)
        throw AppError.badRequest("That code doesn't match. Ask the patient to check the code in their app.");
    }

    const pending = await SampleModel.find({ bookingId: b._id, status: 'pending_collection' })
      .lean<Sample[]>()
      .exec();
    const byId = new Map(pending.map((s) => [s._id.toString(), s]));
    const unknown = input.samples.filter((s) => !byId.has(s.sampleId));
    if (unknown.length)
      throw AppError.badRequest('Some samples are not waiting to be collected; refresh and try again');
    const given = new Set(input.samples.map((s) => s.sampleId));
    if (pending.some((s) => !given.has(s._id.toString())))
      throw AppError.badRequest('Mark every sample as collected or not collected');
    const collected = input.samples.filter((s) => s.collected);
    if (collected.length === 0)
      throw AppError.badRequest('Nothing was collected: mark the visit unsuccessful instead');

    const collectedTestIds = new Set(collected.flatMap((s) => byId.get(s.sampleId)!.testIds.map(String)));
    const collectedItems = b.items.filter((i) => collectedTestIds.has(i.testId.toString()));
    if (!input.preparationFollowed && collectedItems.some((i) => (i.fastingHours ?? 0) > 0)) {
      throw AppError.badRequest(
        'These tests need fasting. Mark the visit unsuccessful (fasting not followed), or collect only samples that need no fasting.',
      );
    }

    const now = occurred(input.occurredAt) ?? new Date();
    const turnaround = Math.max(0, ...collectedItems.map((i) => i.turnaroundHours));
    const status: BookingStatus = collected.length === pending.length ? 'collected' : 'partially_collected';
    const updated = await transition(b._id, ['reached', 'on_the_way'], {
      $set: {
        status,
        collectionCheck: {
          identityVerified: true,
          ...(input.idProofType && { idProofType: input.idProofType }),
          preparationFollowed: input.preparationFollowed,
          at: now,
        },
        expectedReportAt: new Date(now.getTime() + turnaround * 3_600_000),
      },
      $unset: { delay: 1 },
    });
    for (const s of input.samples) {
      await SampleModel.updateOne(
        { _id: s.sampleId, status: 'pending_collection' },
        s.collected
          ? { status: 'collected', collectedAt: now, collectedBy: actor.id }
          : { status: 'not_collected', notCollectedReason: s.reason },
      ).exec();
    }
    await activityService.log({
      bookingId: b._id,
      action: status,
      fromStatus: b.status,
      toStatus: status,
      actor,
      clientEventId: input.clientEventId,
      occurredAt: now,
      note: `${collected.length} of ${pending.length} sample${pending.length === 1 ? '' : 's'} collected${input.note ? `. ${input.note}` : ''}`,
      visibleToPatient: true,
    });
    await notifyPatient(updated, 'sample_collected');

    if (input.payment && b.paymentStatus === 'unpaid' && b.pricing.total > 0) {
      try {
        await paymentService.recordCounter(
          {
            purpose: 'home_collection',
            referenceId: b._id.toString(),
            method: input.payment.method,
            note: 'Collected at the patient’s home',
          },
          actor,
        );
      } catch (err) {
        // The samples are what matter here; a payment problem is followed up at the desk.
        logger.warn({ err, bookingId: b._id.toString() }, 'Could not record payment taken at collection');
        await activityService.log({
          bookingId: b._id,
          action: 'payment_not_recorded',
          actor,
          note: `₹${b.pricing.total} taken by ${input.payment.method} could not be recorded; please check`,
        });
      }
    }
    return bookingDto(await this.reload(b._id.toString()), 'admin', { timeline: true });
  },

  /** The visit didn't work out. The booking waits for staff (or the patient) to pick a new time. */
  async fail(id: string, input: FailVisitInput, actor: AuthUser) {
    const b = await loadBooking(id);
    const repeat = await alreadyApplied(b, input.clientEventId);
    if (repeat) return repeat;
    const at = occurred(input.occurredAt) ?? new Date();
    const updated = await transition(b._id, ['assigned', 'on_the_way', 'reached'], {
      $set: {
        status: 'collection_failed',
        failure: { reason: input.reason, ...(input.note && { note: input.note }), at },
      },
      $unset: { delay: 1 },
    });
    await activityService.log({
      bookingId: b._id,
      action: 'collection_failed',
      fromStatus: b.status,
      toStatus: 'collection_failed',
      actor,
      clientEventId: input.clientEventId,
      occurredAt: at,
      note: `${FAILURE_LABEL[input.reason]}${input.note ? `: ${input.note}` : ''}`,
      visibleToPatient: true,
    });
    await notifyPatient(updated, 'collection_failed', { reason: FAILURE_LABEL[input.reason] });
    return bookingDto(updated, 'admin', { timeline: true });
  },

  /** The technician handed the samples over at the lab. */
  async handover(id: string, input: HandoverInput, actor: AuthUser) {
    const b = await loadBooking(id);
    const repeat = await alreadyApplied(b, input.clientEventId);
    if (repeat) return repeat;
    if (LAB_PHASE.includes(b.status) && b.status !== 'collected' && b.status !== 'partially_collected')
      return bookingDto(b, 'admin', { timeline: true });
    await transition(b._id, ['collected', 'partially_collected'], { status: 'at_lab' });
    await activityService.log({
      bookingId: b._id,
      action: 'at_lab',
      fromStatus: b.status,
      toStatus: 'at_lab',
      actor,
      clientEventId: input.clientEventId,
      occurredAt: occurred(input.occurredAt),
      note: 'Samples handed over to the laboratory',
      visibleToPatient: true,
    });
    await syncLabStatus(b._id, actor);
    return bookingDto(await this.reload(id), 'admin', { timeline: true });
  },

  async reload(id: string) {
    const b = await HomeCollectionBookingModel.findById(id)
      .populate(BOOKING_POPULATE)
      .lean<HomeCollectionBooking>()
      .exec();
    if (!b) throw AppError.notFound('Booking not found');
    return b;
  },
};
