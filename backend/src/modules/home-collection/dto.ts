import type { Types } from 'mongoose';

import { toRef } from '../../core/http/refs.js';
import { addHospitalDays, hospitalToday } from '../../core/time/hospital-time.js';
import { toForMemberDto } from '../family/index.js';
import { toActivityDto } from './activity.service.js';
import type { Activity } from './activity.model.js';
import type { BookingStatus, HomeCollectionBooking } from './booking.model.js';
import { ageOf } from './dates.js';
import type { BookingDto, CollectionReportDto, SampleDto } from './home-collection.validators.js';
import { hospitalSideFailure, patientPolicy, visitFeeOf } from './policy.js';
import type { CollectionReport } from './report.model.js';
import type { Sample } from './sample.model.js';
import type { ResolvedSettings } from './settings.service.js';

/** Who is looking: each sees what their job needs. */
/** The two panels: the patient's own view, and the admin's full one. */
export type BookingView = 'patient' | 'admin';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };
type TechRef = Types.ObjectId | { _id: Types.ObjectId; name: string; phone: string; employeeCode: string };

const refId = (r: unknown) =>
  typeof r === 'object' && r !== null && '_id' in r ? String((r as { _id: unknown })._id) : String(r);
const refName = (r: unknown) =>
  typeof r === 'object' && r !== null && 'name' in r ? String((r as { name: unknown }).name) : undefined;

/** Statuses where the technician has yet to reach the patient. */
const BEFORE_ARRIVAL: BookingStatus[] = ['confirmed', 'approved', 'assigned', 'on_the_way'];
const CLOSED: BookingStatus[] = ['completed', 'cancelled', 'rejected', 'expired'];

export const toSampleDto = (s: Sample): SampleDto => ({
  id: s._id.toString(),
  sampleCode: s.sampleCode,
  sampleType: s.sampleType,
  testIds: s.testIds.map(String),
  tests: s.testNames,
  status: s.status,
  attempt: s.attempt,
  ...(s.collectedAt && { collectedAt: s.collectedAt.toISOString() }),
  ...(s.notCollectedReason && { notCollectedReason: s.notCollectedReason }),
  ...(s.receivedAt && { receivedAt: s.receivedAt.toISOString() }),
  ...(s.rejection && {
    rejection: {
      reason: s.rejection.reason,
      ...(s.rejection.note && { note: s.rejection.note }),
      recollect: s.rejection.recollect,
      at: s.rejection.at.toISOString(),
    },
  }),
  replaced: Boolean(s.replacedById),
});

export const toReportDto = (r: CollectionReport, { staff }: { staff: boolean }): CollectionReportDto => ({
  id: r._id.toString(),
  testIds: r.testIds.map(String),
  tests: r.testNames,
  fileName: r.fileName,
  mimeType: r.mimeType,
  size: r.size,
  status: r.status,
  uploadedAt: r.uploadedAt.toISOString(),
  ...(staff && refName(r.uploadedBy) && { uploadedBy: refName(r.uploadedBy) }),
  ...(r.approvedAt && { approvedAt: r.approvedAt.toISOString() }),
  ...(staff && refName(r.approvedBy) && { approvedBy: refName(r.approvedBy) }),
  ...(staff && r.rejectionNote && { rejectionNote: r.rejectionNote }),
});

/** While the technician is coming: when the patient may need the code. */
const OTP_SHOWN: BookingStatus[] = ['assigned', 'on_the_way', 'reached'];

/**
 * A missed collection: the last day the patient can give the sample at the hospital lab instead
 * (the lab validity days after the missed visit).
 */
export const labVisitUntil = (b: Pick<HomeCollectionBooking, 'status' | 'failure'>, validityDays: number) =>
  b.status === 'collection_failed' && b.failure
    ? addHospitalDays(hospitalToday(b.failure.at), validityDays)
    : undefined;

/**
 * A paid booking whose visit failed on the hospital's side: moving it to the hospital lab gives the
 * home-visit fee back (the tests stay paid for).
 */
export const labVisitRefundOf = (
  b: Pick<HomeCollectionBooking, 'status' | 'failure' | 'pricing' | 'paidAmount' | 'refundedAmount'>,
) =>
  hospitalSideFailure(b) && b.paidAmount > 0
    ? Math.min(visitFeeOf(b.pricing), Math.max(b.paidAmount - b.refundedAmount, 0))
    : 0;

/** Reports reach the patient once approved, and once the booking has been paid for. */
export const reportsLockedFor = (
  b: Pick<HomeCollectionBooking, 'paymentStatus' | 'paidAmount' | 'pricing'>,
) => b.paymentStatus === 'unpaid' && b.pricing.total > 0;

export function toBookingDto(
  b: HomeCollectionBooking,
  ctx: {
    view: BookingView;
    settings: ResolvedSettings;
    samples?: Sample[];
    reports?: CollectionReport[];
    timeline?: Activity[];
    now?: Date;
    /** The hospital's lab validity days (Settings), for a missed collection's lab visit. */
    labValidityDays?: number;
  },
): BookingDto {
  const now = ctx.now ?? new Date();
  const patient = b.patientId as Ref;
  const tech = b.technicianId as TechRef | undefined;
  const staff = ctx.view === 'admin';
  const policy = patientPolicy(b, ctx.settings, now);
  const locked = ctx.view === 'patient' && reportsLockedFor(b);
  const reports = (ctx.reports ?? []).filter((r) => staff || r.status === 'approved');

  return {
    id: b._id.toString(),
    bookingNo: b.bookingNo,
    status: b.status,
    patient: {
      id: refId(patient),
      name: refName(patient) ?? b.patientDetails.name,
      email: typeof patient === 'object' && 'email' in patient ? (patient.email ?? '') : '',
      ...(patient && typeof patient === 'object' && 'phone' in patient && patient.phone
        ? { phone: patient.phone }
        : {}),
    },
    ...(b.forPerson && { forMember: toForMemberDto(b.forPerson) }),
    patientDetails: {
      name: b.patientDetails.name,
      phone: b.patientDetails.phone,
      gender: b.patientDetails.gender,
      ...(b.patientDetails.dateOfBirth && { dateOfBirth: b.patientDetails.dateOfBirth }),
      age: ageOf(b.patientDetails, hospitalToday(now)),
    },
    ...(b.intake && { intake: b.intake }),
    ...{
      address: {
        label: b.address.label,
        houseNo: b.address.houseNo,
        street: b.address.street,
        locality: b.address.locality,
        city: b.address.city,
        ...(b.address.state && { state: b.address.state }),
        pincode: b.address.pincode,
        ...(b.address.landmark && { landmark: b.address.landmark }),
      },
    },
    area: b.areaName,
    branch: toRef(b.branchId as Ref),
    items: b.items.map((i) => ({
      testId: i.testId.toString(),
      name: i.name,
      code: i.code,
      category: i.category,
      sampleType: i.sampleType,
      ...(i.preparation && { preparation: i.preparation }),
      ...(i.fastingHours && { fastingHours: i.fastingHours }),
      turnaroundHours: i.turnaroundHours,
      price: i.price,
      ...(i.includes?.length && {
        includes: i.includes.map((x) => ({
          name: x.name,
          code: x.code,
          ...(x.sampleType && { sampleType: x.sampleType }),
        })),
      }),
    })),
    pricing: { ...b.pricing },
    date: b.date,
    slot: { start: b.slotStart, end: b.slotEnd },
    startsAt: b.startsAt.toISOString(),
    paymentMode: b.paymentMode,
    paymentStatus: b.paymentStatus,
    paidAmount: b.paidAmount,
    refundedAmount: b.refundedAmount,
    ...(b.status === 'pending_payment' &&
      b.holdExpiresAt && { holdExpiresAt: b.holdExpiresAt.toISOString() }),
    ...(tech &&
      typeof tech === 'object' &&
      'name' in tech && {
        technician: {
          id: tech._id.toString(),
          name: tech.name,
          phone: tech.phone,
          employeeCode: tech.employeeCode,
        },
      }),
    ...(b.delay &&
      BEFORE_ARRIVAL.includes(b.status) && {
        delay: {
          etaMinutes: b.delay.etaMinutes,
          ...(b.delay.note && { note: b.delay.note }),
          at: b.delay.at.toISOString(),
        },
      }),
    isLate: BEFORE_ARRIVAL.includes(b.status) && now > b.endsAt,
    ...(b.collectionCheck && {
      collection: {
        identityVerified: b.collectionCheck.identityVerified,
        ...(b.collectionCheck.idProofType && { idProofType: b.collectionCheck.idProofType }),
        preparationFollowed: b.collectionCheck.preparationFollowed,
        at: b.collectionCheck.at.toISOString(),
      },
    }),
    ...(b.failure && {
      failure: {
        reason: b.failure.reason,
        ...(b.failure.note && { note: b.failure.note }),
        at: b.failure.at.toISOString(),
      },
    }),
    ...(ctx.view === 'patient' &&
      ctx.settings.collectionOtp &&
      b.collectionOtp &&
      OTP_SHOWN.includes(b.status) && { collectionOtp: b.collectionOtp }),
    otpRequired: ctx.settings.collectionOtp && Boolean(b.collectionOtp),
    ...(ctx.labValidityDays !== undefined &&
      labVisitUntil(b, ctx.labValidityDays) && { labVisitUntil: labVisitUntil(b, ctx.labValidityDays) }),
    ...(b.labOrderId && b.labOrderNo && { labOrder: { id: b.labOrderId.toString(), orderNo: b.labOrderNo } }),
    ...(b.cancellation && {
      cancellation: {
        reason: b.cancellation.reason,
        by: b.cancellation.by,
        at: b.cancellation.at.toISOString(),
      },
    }),
    samples: (ctx.samples ?? []).map(toSampleDto),
    reports: locked ? [] : reports.map((r) => toReportDto(r, { staff })),
    reportsLocked: locked && reports.length > 0,
    ...(b.expectedReportAt && { expectedReportAt: b.expectedReportAt.toISOString() }),
    // Completed bookings from before this was recorded: their last change.
    ...(b.status === 'completed' && { completedAt: (b.completedAt ?? b.updatedAt).toISOString() }),
    reportDelayed: Boolean(b.expectedReportAt && now > b.expectedReportAt && !CLOSED.includes(b.status)),
    visit: b.visit,
    rescheduleCount: b.rescheduleCount,
    ...(b.notes && { notes: b.notes }),
    canCancel: ctx.view === 'patient' ? policy.canCancel : false,
    canReschedule: ctx.view === 'patient' ? policy.canReschedule : false,
    cancelRefund: ctx.view === 'patient' ? policy.cancelRefund : 0,
    ...(ctx.view === 'patient' &&
      policy.cancelFee > 0 && { cancelFee: policy.cancelFee, cancelFeeReason: policy.cancelFeeReason! }),
    ...(labVisitRefundOf(b) > 0 && { labVisitRefund: labVisitRefundOf(b) }),
    ...(ctx.timeline && {
      timeline: ctx.timeline.map((a) => {
        const dto = toActivityDto(a);
        return {
          action: dto.action,
          ...(dto.toStatus && { toStatus: dto.toStatus }),
          at: dto.occurredAt,
          ...(dto.note && { note: dto.note }),
          // Patients see which team acted, not staff names.
          ...(dto.actor && {
            actor:
              ctx.view === 'patient'
                ? { name: '', role: dto.actor.role }
                : { name: dto.actor.name, role: dto.actor.role },
          }),
        };
      }),
    }),
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}
