import type { Types } from 'mongoose';

import { toRef } from '../../core/http/refs.js';
import { hospitalToday } from '../../core/time/hospital-time.js';
import { toForMemberDto } from '../family/index.js';
import { toActivityDto } from './activity.service.js';
import type { Activity } from './activity.model.js';
import type { BookingStatus, HomeCollectionBooking } from './booking.model.js';
import { ageOn } from './dates.js';
import type { BookingDto, CollectionReportDto, SampleDto } from './home-collection.validators.js';
import { patientPolicy } from './policy.js';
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

/** Reports reach the patient once approved, and once the booking has been paid for. */
export const reportsLockedFor = (b: Pick<HomeCollectionBooking, 'paymentStatus' | 'paidAmount' | 'pricing'>) =>
  b.paymentStatus === 'unpaid' && b.pricing.total > 0;

export function toBookingDto(
  b: HomeCollectionBooking,
  ctx: {
    view: BookingView;
    settings: ResolvedSettings;
    samples?: Sample[];
    reports?: CollectionReport[];
    timeline?: Activity[];
    now?: Date;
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
      ...(patient && typeof patient === 'object' && 'phone' in patient && patient.phone ? { phone: patient.phone } : {}),
    },
    ...(b.forPerson && { forMember: toForMemberDto(b.forPerson) }),
    patientDetails: {
      name: b.patientDetails.name,
      phone: b.patientDetails.phone,
      gender: b.patientDetails.gender,
      dateOfBirth: b.patientDetails.dateOfBirth,
      age: ageOn(b.patientDetails.dateOfBirth, hospitalToday(now)),
    },
    ...({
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
    }),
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
    })),
    pricing: { ...b.pricing },
    date: b.date,
    slot: { start: b.slotStart, end: b.slotEnd },
    startsAt: b.startsAt.toISOString(),
    paymentMode: b.paymentMode,
    paymentStatus: b.paymentStatus,
    paidAmount: b.paidAmount,
    refundedAmount: b.refundedAmount,
    ...(b.status === 'pending_payment' && b.holdExpiresAt && { holdExpiresAt: b.holdExpiresAt.toISOString() }),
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
    ...(b.delay && BEFORE_ARRIVAL.includes(b.status) && {
      delay: { etaMinutes: b.delay.etaMinutes, ...(b.delay.note && { note: b.delay.note }), at: b.delay.at.toISOString() },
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
      failure: { reason: b.failure.reason, ...(b.failure.note && { note: b.failure.note }), at: b.failure.at.toISOString() },
    }),
    ...(b.cancellation && {
      cancellation: { reason: b.cancellation.reason, by: b.cancellation.by, at: b.cancellation.at.toISOString() },
    }),
    samples: (ctx.samples ?? []).map(toSampleDto),
    reports: locked ? [] : reports.map((r) => toReportDto(r, { staff })),
    reportsLocked: locked && reports.length > 0,
    ...(b.expectedReportAt && { expectedReportAt: b.expectedReportAt.toISOString() }),
    reportDelayed: Boolean(b.expectedReportAt && now > b.expectedReportAt && !CLOSED.includes(b.status)),
    visit: b.visit,
    rescheduleCount: b.rescheduleCount,
    ...(b.notes && { notes: b.notes }),
    canCancel: ctx.view === 'patient' ? policy.canCancel : false,
    canReschedule: ctx.view === 'patient' ? policy.canReschedule : false,
    cancelRefund: ctx.view === 'patient' ? policy.cancelRefund : 0,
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
            actor: ctx.view === 'patient' ? { name: '', role: dto.actor.role } : { name: dto.actor.name, role: dto.actor.role },
          }),
        };
      }),
    }),
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}
