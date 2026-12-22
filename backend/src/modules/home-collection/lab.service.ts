import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { escapeRegex } from '../../infra/crud-repository.js';
import { storage } from '../../infra/storage.js';
import { activityService } from './activity.service.js';
import { HomeCollectionBookingModel, type HomeCollectionBooking } from './booking.model.js';
import {
  BOOKING_POPULATE,
  bookingDto,
  LAB_PHASE,
  loadBooking,
  loadFor,
  replaceSample,
  syncLabStatus,
  transition,
} from './booking.store.js';
import { ageOf, hospitalToday } from './dates.js';
import { reportsLockedFor, toReportDto, toSampleDto } from './dto.js';
import type {
  LabSampleDto,
  ListSamplesQuery,
  RejectSampleInput,
  SampleStatusInput,
} from './home-collection.validators.js';
import { notifyPatient } from './notify.js';
import { CollectionReportModel, type CollectionReport, type ReportStatus } from './report.model.js';
import { SampleModel, type Sample, type SampleRejectionReason, type SampleStatus } from './sample.model.js';

export const REJECTION_LABEL: Record<SampleRejectionReason, string> = {
  insufficient: 'not enough sample',
  damaged: 'the sample was damaged',
  contaminated: 'the sample was contaminated',
  incorrectly_labelled: 'the label did not match',
  unsuitable: 'the sample was not suitable for testing',
  other: 'it could not be tested',
};

/** Which status each lab step comes from. */
const SAMPLE_STEPS: Record<SampleStatusInput['status'], SampleStatus[]> = {
  received: ['collected'],
  processing: ['received'],
  processing_completed: ['processing'],
  report_generated: ['processing_completed', 'processing'],
};
const REJECTABLE_SAMPLE: SampleStatus[] = ['collected', 'received', 'processing', 'processing_completed'];

/** Report files we accept, checked by their first bytes, not the declared type. */
const ALLOWED_FILES = [
  { mimeType: 'application/pdf', extension: '.pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  { mimeType: 'image/jpeg', extension: '.jpg', magic: [0xff, 0xd8, 0xff] },
  { mimeType: 'image/png', extension: '.png', magic: [0x89, 0x50, 0x4e, 0x47] },
];

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string };

function cleanFileName(name: string, extension: string) {
  const base = name
    .replace(/\.[^.]*$/, '')
    .replace(/[^\w\s.()-]/g, '')
    .trim()
    .slice(0, 100);
  return `${base || 'report'}${extension}`;
}

function toLabSample(s: Sample, b: HomeCollectionBooking): LabSampleDto {
  return {
    ...toSampleDto(s),
    booking: {
      id: b._id.toString(),
      bookingNo: b.bookingNo,
      status: b.status,
      patientName: b.patientDetails.name,
      gender: b.patientDetails.gender,
      age: ageOf(b.patientDetails, hospitalToday()),
      date: b.date,
      branch: toRef(b.branchId as Ref),
    },
  };
}

async function loadSample(id: string) {
  const sample = await SampleModel.findById(id).lean<Sample>().exec();
  if (!sample) throw AppError.notFound('Sample not found');
  return sample;
}

async function loadReport(id: string) {
  const report = await CollectionReportModel.findById(id).lean<CollectionReport>().exec();
  if (!report) throw AppError.notFound('Report not found');
  return report;
}

async function moveReport(report: CollectionReport, from: ReportStatus[], update: Record<string, unknown>) {
  const updated = await CollectionReportModel.findOneAndUpdate(
    { _id: report._id, status: { $in: from } },
    update,
    { returnDocument: 'after' },
  )
    .lean<CollectionReport>()
    .exec();
  if (!updated)
    throw AppError.conflict('This report was changed by someone else. Refresh to see the latest.');
  return updated;
}

/** Samples whose every test now has a report on file are marked report_generated. */
async function markReportedSamples(bookingId: Types.ObjectId) {
  const reports = await CollectionReportModel.find({ bookingId, status: { $ne: 'rejected' } })
    .lean<CollectionReport[]>()
    .exec();
  const covered = new Set(reports.flatMap((r) => r.testIds.map(String)));
  const samples = await SampleModel.find({
    bookingId,
    status: { $in: ['received', 'processing', 'processing_completed'] },
    replacedById: { $exists: false },
  })
    .lean<Sample[]>()
    .exec();
  for (const s of samples) {
    if (s.testIds.every((t) => covered.has(t.toString()))) {
      await SampleModel.updateOne({ _id: s._id, status: s.status }, { status: 'report_generated' }).exec();
    }
  }
}

export const labService = {
  /** The lab's worklist: samples by status, searchable by sample code or booking no. */
  async listSamples({ page, limit, status, search, bookingId, branchId }: ListSamplesQuery) {
    const bookingFilter: Record<string, unknown> = {};
    if (branchId) bookingFilter.branchId = new Types.ObjectId(branchId);
    let bookingIds: Types.ObjectId[] | undefined;
    if (search || branchId) {
      const pattern = search ? new RegExp(escapeRegex(search), 'i') : undefined;
      const matches = await HomeCollectionBookingModel.find({
        ...bookingFilter,
        ...(pattern && { bookingNo: pattern }),
      })
        .select('_id')
        .limit(500)
        .lean<Pick<HomeCollectionBooking, '_id'>[]>()
        .exec();
      bookingIds = matches.map((b) => b._id);
    }
    const pattern = search ? new RegExp(escapeRegex(search), 'i') : undefined;
    const filter: Record<string, unknown> = {
      ...(status ? { status } : { status: { $nin: ['pending_collection', 'cancelled'] } }),
      ...(bookingId && { bookingId: new Types.ObjectId(bookingId) }),
    };
    if (pattern) filter.$or = [{ sampleCode: pattern }, { bookingId: { $in: bookingIds ?? [] } }];
    else if (bookingIds) filter.bookingId = { $in: bookingIds };

    const [items, total] = await Promise.all([
      SampleModel.find(filter)
        .sort({ updatedAt: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<Sample[]>()
        .exec(),
      SampleModel.countDocuments(filter).exec(),
    ]);
    const bookings = await HomeCollectionBookingModel.find({ _id: { $in: items.map((s) => s.bookingId) } })
      .populate(BOOKING_POPULATE)
      .lean<HomeCollectionBooking[]>()
      .exec();
    const byId = new Map(bookings.map((b) => [b._id.toString(), b]));
    return {
      items: items
        .filter((s) => byId.has(s.bookingId.toString()))
        .map((s) => toLabSample(s, byId.get(s.bookingId.toString())!)),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  /** Received at the lab → processing → done → report generated. */
  async updateSample(id: string, { status, note }: SampleStatusInput, actor: AuthUser) {
    const sample = await loadSample(id);
    if (sample.replacedById) throw AppError.badRequest('This sample was replaced by a newer one');
    const booking = await loadBooking(sample.bookingId.toString());
    // Received straight from the technician's bag (they forgot to tap "handed over").
    if (
      status === 'received' &&
      (booking.status === 'collected' || booking.status === 'partially_collected')
    ) {
      await transition(booking._id, ['collected', 'partially_collected'], { status: 'at_lab' }).catch(
        () => undefined,
      );
    }
    const updated = await SampleModel.findOneAndUpdate(
      { _id: id, status: { $in: SAMPLE_STEPS[status] } },
      { status, ...(status === 'received' && { receivedAt: new Date(), receivedBy: actor.id }) },
      { returnDocument: 'after' },
    )
      .lean<Sample>()
      .exec();
    if (!updated) {
      throw AppError.conflict(
        `Sample ${sample.sampleCode} is ${sample.status.replaceAll('_', ' ')}: it can't be marked ${status.replaceAll('_', ' ')}`,
      );
    }
    await activityService.log({
      bookingId: sample.bookingId,
      sampleId: sample._id,
      action: `sample_${status}`,
      fromStatus: sample.status,
      toStatus: status,
      actor,
      note: `${sample.sampleCode} (${sample.sampleType})${note ? `: ${note}` : ''}`,
      visibleToPatient: status === 'received',
    });
    const synced = await syncLabStatus(sample.bookingId, actor);
    return toLabSample(updated, synced ? await loadBooking(synced._id.toString()) : booking);
  },

  /** Unusable sample: rejected with a reason; optionally a new one is asked for. */
  async rejectSample(id: string, input: RejectSampleInput, actor: AuthUser) {
    const sample = await loadSample(id);
    const updated = await SampleModel.findOneAndUpdate(
      { _id: id, status: { $in: REJECTABLE_SAMPLE }, replacedById: { $exists: false } },
      {
        status: 'rejected',
        rejection: {
          reason: input.reason,
          ...(input.note && { note: input.note }),
          recollect: input.recollect,
          at: new Date(),
          by: actor.id,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<Sample>()
      .exec();
    if (!updated) throw AppError.conflict(`Sample ${sample.sampleCode} can't be rejected now`);
    if (input.recollect) await replaceSample(updated);
    await activityService.log({
      bookingId: sample.bookingId,
      sampleId: sample._id,
      action: 'sample_rejected',
      fromStatus: sample.status,
      toStatus: 'rejected',
      actor,
      note: `${sample.sampleCode}: ${REJECTION_LABEL[input.reason]}${input.note ? ` (${input.note})` : ''}${input.recollect ? '. A new sample will be collected.' : ''}`,
      visibleToPatient: true,
    });
    const booking =
      (await syncLabStatus(sample.bookingId, actor)) ?? (await loadBooking(sample.bookingId.toString()));
    if (input.recollect) {
      await notifyPatient(booking, 'recollection_required', {
        tests: sample.testNames.join(', '),
        reason: REJECTION_LABEL[input.reason],
      });
    }
    return toLabSample(updated, await loadBooking(sample.bookingId.toString()));
  },

  /** A report file for some of the booking's tests. It reaches the patient only once approved. */
  async uploadReport(
    bookingId: string,
    file: { buffer: Buffer; originalname: string } | undefined,
    testIds: string[],
    actor: AuthUser,
  ) {
    if (!file) throw AppError.badRequest('Attach the report file');
    const kind = ALLOWED_FILES.find((k) => k.magic.every((byte, i) => file.buffer[i] === byte));
    if (!kind) throw AppError.badRequest('Upload a PDF, JPG or PNG file');

    const booking = await loadBooking(bookingId);
    if (
      !LAB_PHASE.includes(booking.status) ||
      booking.status === 'collected' ||
      booking.status === 'partially_collected'
    )
      throw AppError.badRequest('Reports can be added once the samples are at the laboratory');
    const items = new Map(booking.items.map((i) => [i.testId.toString(), i]));
    const unknown = testIds.filter((t) => !items.has(t));
    if (unknown.length)
      throw AppError.badRequest('Some tests are not part of this booking', { testIds: unknown });
    const existing = await CollectionReportModel.find({ bookingId, status: { $ne: 'rejected' } })
      .lean<CollectionReport[]>()
      .exec();
    const taken = new Set(existing.flatMap((r) => r.testIds.map(String)));
    const clash = testIds.filter((t) => taken.has(t));
    if (clash.length) {
      throw AppError.conflict(
        `There is already a report for ${clash.map((t) => items.get(t)!.name).join(', ')}. Reject it first to replace it.`,
      );
    }

    const stored = await storage.save(file.buffer, {
      folder: 'home-collection-reports',
      extension: kind.extension,
    });
    const report = await CollectionReportModel.create({
      bookingId: booking._id,
      testIds,
      testNames: testIds.map((t) => items.get(t)!.name),
      fileName: cleanFileName(file.originalname, kind.extension),
      mimeType: kind.mimeType,
      size: file.buffer.length,
      storageKey: stored.key,
      provider: stored.provider,
      status: 'uploaded',
      uploadedBy: actor.id,
    });
    await markReportedSamples(booking._id);
    await activityService.log({
      bookingId: booking._id,
      action: 'report_uploaded',
      actor,
      note: `${report.fileName} for ${report.testNames.join(', ')}`,
    });
    await syncLabStatus(booking._id, actor);
    return bookingDto(await loadBooking(bookingId), 'admin', { timeline: true });
  },

  /**
   * Admin releases a checked report to the patient. When every test is reported the booking is
   * completed; before that it shows the reports so far.
   */
  async approveReport(id: string, actor: AuthUser) {
    const report = await loadReport(id);
    const updated = await moveReport(report, ['uploaded'], {
      status: 'approved',
      approvedBy: actor.id,
      approvedAt: new Date(),
    });
    await activityService.log({
      bookingId: report.bookingId,
      action: 'report_approved',
      actor,
      note: `Report ready: ${updated.testNames.join(', ')}`,
      visibleToPatient: true,
    });
    const booking =
      (await syncLabStatus(report.bookingId, actor)) ?? (await loadBooking(report.bookingId.toString()));
    await notifyPatient(booking, 'report_ready', { tests: updated.testNames.join(', ') });
    return toReportDto(updated, { staff: true });
  },

  /** Wrong or faulty file: kept for the record, but never shown; a new one can then be uploaded. */
  async rejectReport(id: string, note: string, actor: AuthUser) {
    const report = await loadReport(id);
    const updated = await moveReport(report, ['uploaded'], {
      status: 'rejected',
      rejectedBy: actor.id,
      rejectedAt: new Date(),
      rejectionNote: note,
    });
    await activityService.log({
      bookingId: report.bookingId,
      action: 'report_rejected',
      actor,
      note: `${updated.testNames.join(', ')}: ${note}`,
    });
    return toReportDto(updated, { staff: true });
  },

  /** Uploaded reports waiting for the admin to release them. */
  async reportQueue() {
    const reports = await CollectionReportModel.find({ status: 'uploaded' })
      .populate([{ path: 'uploadedBy', select: 'name' }])
      .sort({ uploadedAt: 1 })
      .limit(200)
      .lean<CollectionReport[]>()
      .exec();
    const bookings = await HomeCollectionBookingModel.find({ _id: { $in: reports.map((r) => r.bookingId) } })
      .select('bookingNo patientDetails')
      .lean<HomeCollectionBooking[]>()
      .exec();
    const byId = new Map(bookings.map((b) => [b._id.toString(), b]));
    return reports.map((r) => {
      const b = byId.get(r.bookingId.toString());
      return {
        ...toReportDto(r, { staff: true }),
        booking: {
          id: r.bookingId.toString(),
          bookingNo: b?.bookingNo ?? '',
          patientName: b?.patientDetails.name ?? '',
        },
      };
    });
  },

  /**
   * For a doctor seeing this person: their released reports, newest first. `familyMemberId` left out
   * means the account holder.
   */
  async releasedFor(patientId: string, familyMemberId?: string) {
    const bookings = await HomeCollectionBookingModel.find({ patientId, personKey: familyMemberId ?? 'self' })
      .sort({ startsAt: -1 })
      .limit(50)
      .select('date')
      .lean<Pick<HomeCollectionBooking, '_id' | 'date'>[]>()
      .exec();
    const reports = await CollectionReportModel.find({
      bookingId: { $in: bookings.map((b) => b._id) },
      status: 'approved',
    })
      .lean<CollectionReport[]>()
      .exec();
    return bookings.flatMap((b) => {
      const own = reports.filter((r) => r.bookingId.equals(b._id));
      if (!own.length) return [];
      return [
        {
          orderId: b._id.toString(),
          date: b.date,
          tests: [...new Set(own.flatMap((r) => r.testNames))],
          files: own.map((r) => ({ id: r._id.toString(), fileName: r.fileName })),
        },
      ];
    });
  },

  /** A 5-minute link to a released report. The caller has checked who may see it. */
  async releasedLink(bookingId: string, reportId: string, apiBaseUrl: string) {
    const report = await CollectionReportModel.findOne({ _id: reportId, bookingId, status: 'approved' })
      .lean<CollectionReport>()
      .exec();
    if (!report) throw AppError.notFound('Report not found');
    return storage.downloadLink(
      { key: report.storageKey, provider: report.provider },
      report.fileName,
      apiBaseUrl,
    );
  },

  /** A 5-minute download link. Patients: approved reports of a paid booking only. */
  async reportLink(bookingId: string, reportId: string, actor: AuthUser, apiBaseUrl: string) {
    const { booking, view } = await loadFor(bookingId, actor);
    const report = await CollectionReportModel.findOne({ _id: reportId, bookingId: booking._id })
      .lean<CollectionReport>()
      .exec();
    if (!report || (view === 'patient' && report.status !== 'approved'))
      throw AppError.notFound('Report not found');
    if (view === 'patient' && reportsLockedFor(booking))
      throw AppError.forbidden('Reports are available once the booking is paid');
    return storage.downloadLink(
      { key: report.storageKey, provider: report.provider },
      report.fileName,
      apiBaseUrl,
    );
  },
};
