import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { logger } from '../../core/logger.js';
import { hasPermissions } from '../../core/middleware/authenticate.js';
import { formatHospitalDate, hospitalDateTime, hospitalToday } from '../../core/time/hospital-time.js';
import { appointmentService, onVisitCompleted, type Appointment } from '../appointments/index.js';
import { doctorService } from '../doctors/index.js';
import { familyService } from '../family/index.js';
import { homeLabService } from '../home-collection/index.js';
import { inboxService } from '../inbox/index.js';
import { activeItems, labOrderService } from '../lab-orders/index.js';
import {
  linkTests,
  PRESCRIPTION_EDIT_HOURS,
  prescriptionDetails,
  prescriptionService,
  renderPrescriptionPdf,
  type SavePrescriptionInput,
} from '../teleconsult/index.js';
import { userService } from '../users/index.js';
import { VisitRecordModel, type VisitRecord } from './visit.model.js';
import type {
  FinishVisitInput,
  MyPrescriptionsQuery,
  PrescriptionListItem,
  UpdateVisitInput,
  VisitDto,
  VisitFeedbackInput,
  VisitHistoryDto,
  VisitPrescriptionDto,
} from './visit.validators.js';

/** The patient can rate a visit for this many days. */
const FEEDBACK_DAYS = 30;
const DAY_MS = 24 * 3_600_000;

const patientLink = (id: string) => `/my-appointments/${id}`;

const recordOf = (appointmentId: string) =>
  VisitRecordModel.findOne({ appointmentId }).lean<VisitRecord>().exec();

/** A hospital visit and who is asking; 404 when it isn't theirs to see. */
async function load(id: string, actor: AuthUser) {
  const a = await appointmentService.getRecord(id);
  // Video consultations have their own page, notes and prescription.
  if (a.mode === 'video') throw AppError.notFound('Visit not found');
  const dto = appointmentService.toDto(a);
  if (actor.role === 'patient') {
    if (dto.patient.id !== actor.id) throw AppError.notFound('Visit not found');
    return { a, dto, isDoctor: false };
  }
  const isDoctor = (await doctorService.findByUserId(actor.id))?.id === dto.doctor.id;
  if (!isDoctor && !hasPermissions(actor, ['appointments.view'])) throw AppError.notFound('Visit not found');
  return { a, dto, isDoctor };
}

/** Medical history is for the doctor seeing the patient, not for other staff. */
async function loadForHistory(id: string, actor: AuthUser) {
  const { a, dto, isDoctor } = await load(id, actor);
  if (!isDoctor) throw AppError.forbidden('Only the doctor of this visit can see the medical history');
  if (a.status === 'cancelled') throw AppError.forbidden('This visit was cancelled');
  return { a, dto, memberId: a.forPerson?.memberId.toString() };
}

/** Full years between two "YYYY-MM-DD" dates. */
export function ageOn(dateOfBirth: string, today: string) {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

/** Why the visit's doctor can't write now, or undefined when they can: during the visit and for a day after. */
export function editProblem(a: Pick<Appointment, 'status' | 'completedAt'>, now = new Date()) {
  if (a.status === 'checked_in') return undefined;
  if (a.status !== 'completed')
    return 'Notes and prescriptions can be written once the patient has checked in';
  const open =
    a.completedAt && now.getTime() <= a.completedAt.getTime() + PRESCRIPTION_EDIT_HOURS * 3_600_000;
  return open
    ? undefined
    : `Prescriptions can be changed for ${PRESCRIPTION_EDIT_HOURS} hours after the visit`;
}

function toPrescriptionDto(a: Appointment, r: VisitRecord): VisitPrescriptionDto | null {
  const p = r.prescription;
  if (!p) return null;
  const dto = appointmentService.toDto(a);
  return {
    ...prescriptionDetails(p, a),
    id: r._id.toString(),
    patientName: dto.forMember?.name ?? dto.patient.name,
    version: p.version,
    issuedAt: p.issuedAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    consultedAt: a.startsAt.toISOString(),
  };
}

function checkPrescription(p: SavePrescriptionInput, before?: VisitRecord['prescription']) {
  // An amendment may keep a follow-up date that has passed meanwhile.
  if (p.followUpDate && p.followUpDate < hospitalToday() && p.followUpDate !== before?.followUpDate)
    throw AppError.badRequest('The follow-up date must be today or later');
}

async function save(a: Appointment, { notes, prescription }: UpdateVisitInput) {
  const id = a._id.toString();
  const dto = appointmentService.toDto(a);
  const before = await recordOf(id);
  if (prescription) checkPrescription(prescription, before?.prescription);
  const now = new Date();
  await VisitRecordModel.updateOne(
    { appointmentId: id },
    {
      $setOnInsert: { patientId: dto.patient.id, doctorId: dto.doctor.id },
      $set: {
        ...(notes && { doctorNotes: notes }),
        ...(prescription && {
          prescription: {
            ...prescription,
            tests: await linkTests(prescription.tests),
            version: (before?.prescription?.version ?? 0) + 1,
            issuedAt: before?.prescription?.issuedAt ?? now,
            updatedAt: now,
          },
        }),
      },
      ...(notes === '' && { $unset: { doctorNotes: 1 } }),
    },
    { upsert: true, runValidators: true },
  ).exec();
  if (prescription) await appointmentService.setPrescribed(id, prescription.followUpDate);
  return { amended: Boolean(before?.prescription) };
}

const onDate = (date: string) => formatHospitalDate(hospitalDateTime(date, '12:00'));

/** Told once per visit, however it was completed (by the doctor or the front desk). */
async function notifyCompleted(a: Appointment) {
  const dto = appointmentService.toDto(a);
  const who = dto.forMember ? `${dto.forMember.name}'s visit` : 'Your visit';
  await inboxService.notify({
    userId: dto.patient.id,
    event: 'visit.completed',
    title: 'Visit completed',
    body: [
      `${who} to ${dto.doctor.name} on ${onDate(dto.date)} is complete.`,
      dto.hasPrescription && 'The prescription is ready to view and download in the app.',
      dto.followUpDate &&
        `A follow-up is advised on ${onDate(dto.followUpDate)}: you can book it in the app.`,
      dto.paymentStatus === 'unpaid' &&
        dto.fee > 0 &&
        `The fee of ₹${dto.fee.toLocaleString('en-IN')} is still to be paid, at the reception or in the app.`,
    ]
      .filter(Boolean)
      .join(' '),
    link: patientLink(dto.id),
    refId: dto.id,
    channels: { email: true, sms: true },
  });
}

onVisitCompleted(async (a) => {
  try {
    const id = a._id.toString();
    if (a.completionNotifiedAt) {
      // Done was undone and pressed again: only news since then is worth another message.
      const issued = (await recordOf(id))?.prescription?.updatedAt;
      if (!issued || issued <= a.completionNotifiedAt) return;
    }
    await notifyCompleted(a);
    await appointmentService.setCompletionNotified(id);
  } catch (err) {
    logger.warn({ err, appointmentId: a._id.toString() }, 'Visit completed message failed');
  }
});

export const visitService = {
  /** Patient (own), the visit's doctor, or staff who see appointments. */
  async get(id: string, actor: AuthUser): Promise<VisitDto> {
    const { a, isDoctor } = await load(id, actor);
    const record = await recordOf(id);
    return {
      appointment: await appointmentService.getById(id, actor),
      // Until the visit is over a prescription is the doctor's draft.
      prescription: record && (isDoctor || a.status === 'completed') ? toPrescriptionDto(a, record) : null,
      canEdit: isDoctor && !editProblem(a),
      ...(isDoctor && record?.doctorNotes && { doctorNotes: record.doctorNotes }),
    };
  },

  /**
   * The visit's doctor only: who the patient is and the same person's earlier visits, with any
   * doctor of the hospital, and lab reports. A family member's history is their own, never the
   * account holder's.
   */
  async history(id: string, actor: AuthUser): Promise<VisitHistoryDto> {
    const { a, dto, memberId } = await loadForHistory(id, actor);
    const [account, family, earlier, video, orders, homeReports] = await Promise.all([
      userService.getById(dto.patient.id),
      memberId ? familyService.listMine(dto.patient.id) : [],
      appointmentService.earlierVisits(a),
      prescriptionService.issuedTo(dto.patient.id),
      labOrderService.withReports(dto.patient.id, memberId),
      homeLabService.releasedFor(dto.patient.id, memberId),
    ]);
    const records = await VisitRecordModel.find({ appointmentId: { $in: earlier.map((v) => v._id) } })
      .lean<VisitRecord[]>()
      .exec();
    const recordFor = new Map(records.map((r) => [r.appointmentId.toString(), r]));
    const videoFor = new Map(video.map((p) => [p.appointmentId.toString(), p]));
    // A family member may have been removed since: then only their name is known.
    const person = memberId ? family.find((m) => m.id === memberId) : account;
    return {
      patient: {
        name: dto.forMember?.name ?? dto.patient.name,
        ...(person?.dateOfBirth && { age: ageOn(person.dateOfBirth, hospitalToday()) }),
        ...(person?.gender && { gender: person.gender }),
        ...(!memberId && account.bloodGroup && { bloodGroup: account.bloodGroup }),
      },
      visits: earlier.map((v) => {
        const { id: visitId, mode, date, doctor, department, notes } = appointmentService.toDto(v);
        const record = recordFor.get(visitId);
        const content = record?.prescription ?? videoFor.get(visitId);
        return {
          id: visitId,
          mode,
          date,
          doctor,
          department,
          ...(notes && { reason: notes }),
          prescription: content ? prescriptionDetails(content, v) : null,
          ...(record?.doctorNotes && doctor.id === dto.doctor.id && { doctorNotes: record.doctorNotes }),
        };
      }),
      reports: [
        ...homeReports,
        ...orders.map((o) => ({
          orderId: o._id.toString(),
          date: o.date,
          tests: activeItems(o).map((i) => i.name),
          files: o.reports.map((r) => ({ id: r._id.toString(), fileName: r.fileName })),
        })),
      ].sort((x, y) => y.date.localeCompare(x.date)),
    };
  },

  /** A download link for one of the lab reports listed above, and no others. */
  async historyReport(
    { id, orderId, reportId }: { id: string; orderId: string; reportId: string },
    actor: AuthUser,
    apiBaseUrl: string,
  ) {
    const { dto, memberId } = await loadForHistory(id, actor);
    const [orders, homeReports] = await Promise.all([
      labOrderService.withReports(dto.patient.id, memberId),
      homeLabService.releasedFor(dto.patient.id, memberId),
    ]);
    if (homeReports.some((r) => r.orderId === orderId))
      return homeLabService.releasedLink(orderId, reportId, apiBaseUrl);
    if (!orders.some((o) => o._id.toString() === orderId)) throw AppError.notFound('Report not found');
    return labOrderService.reportLink(orderId, reportId, actor, apiBaseUrl);
  },

  /** The visit's doctor: saves the notes and prescription and completes the visit, in one step. */
  async finish(id: string, actor: AuthUser, input: FinishVisitInput): Promise<VisitDto> {
    const { a, isDoctor } = await load(id, actor);
    if (!isDoctor)
      throw AppError.forbidden('Only the doctor of this visit can finish it with a prescription');
    if (a.status !== 'checked_in')
      throw AppError.badRequest(
        a.status === 'completed' ? 'This visit is already marked done' : 'The patient has not checked in yet',
      );
    if (input.notes !== undefined || input.prescription) await save(a, input);
    await appointmentService.updateStatus(id, { status: 'completed' });
    return this.get(id, actor);
  },

  /** The visit's doctor: writes or amends notes and prescription, during the visit or soon after. */
  async update(id: string, actor: AuthUser, input: UpdateVisitInput): Promise<VisitDto> {
    const { a, dto, isDoctor } = await load(id, actor);
    if (!isDoctor) throw AppError.forbidden('Only the doctor of this visit can change its prescription');
    const problem = editProblem(a);
    if (problem) throw AppError.badRequest(problem);
    const { amended } = await save(a, input);
    // During the visit nothing is sent: the message comes when it is completed.
    if (input.prescription && a.status === 'completed')
      await inboxService.notify({
        userId: dto.patient.id,
        event: amended ? 'visit.prescription_updated' : 'visit.prescription_issued',
        title: amended ? 'Prescription updated' : 'Your prescription is ready',
        body: `${dto.doctor.name} ${amended ? 'updated' : 'issued'} the prescription for the visit on ${onDate(dto.date)}. View or download it in the app.`,
        link: patientLink(id),
        refId: id,
        channels: { email: true, sms: true },
      });
    return this.get(id, actor);
  },

  /**
   * Patient: every prescription of theirs and their family's, from hospital visits and video
   * consultations, newest first. One patient has few, so both lists are merged in memory; only the
   * page asked for is loaded in full.
   */
  async myPrescriptions(patientId: string, { page, limit }: MyPrescriptionsQuery) {
    const [video, records] = await Promise.all([
      prescriptionService.issuedTo(patientId),
      VisitRecordModel.find({ patientId, prescription: { $exists: true } })
        .lean<VisitRecord[]>()
        .exec(),
    ]);
    const visits = await appointmentService.getRecords(records.map((r) => r.appointmentId.toString()));
    const entries: { issuedAt: Date; load: () => Promise<PrescriptionListItem> }[] = [
      ...video.map((p) => ({
        issuedAt: p.issuedAt,
        load: async () => ({ ...(await prescriptionService.toDto(p)), mode: 'video' as const }),
      })),
      ...records.flatMap((r) => {
        const a = visits.get(r.appointmentId.toString());
        // Until the visit is over it is the doctor's draft.
        if (a?.status !== 'completed') return [];
        const mode = a.mode === 'home_visit' ? ('home_visit' as const) : ('in_person' as const);
        const load = () => Promise.resolve({ ...toPrescriptionDto(a, r)!, mode });
        return [{ issuedAt: r.prescription!.issuedAt, load }];
      }),
    ].sort((x, y) => y.issuedAt.getTime() - x.issuedAt.getTime());
    const skip = toSkip({ page, limit });
    return {
      items: await Promise.all(entries.slice(skip, skip + limit).map((e) => e.load())),
      meta: buildPaginationMeta({ page, limit }, entries.length),
    };
  },

  async pdf(id: string, actor: AuthUser) {
    const { appointment, prescription } = await this.get(id, actor);
    if (!prescription) throw AppError.notFound('No prescription has been issued for this visit');
    return {
      fileName: `prescription-${appointment.date}.pdf`,
      pdf: await renderPrescriptionPdf(prescription, appointment),
    };
  },

  /** The patient rates their completed visit, once. Seen by staff, never published. */
  async feedback(id: string, actor: AuthUser, input: VisitFeedbackInput) {
    const { a } = await load(id, actor);
    if (a.status !== 'completed') throw AppError.badRequest('You can rate a visit once it is complete');
    if (Date.now() - a.startsAt.getTime() > FEEDBACK_DAYS * DAY_MS)
      throw AppError.badRequest(`A visit can be rated for ${FEEDBACK_DAYS} days`);
    if (!(await appointmentService.setFeedback(id, input)))
      throw AppError.conflict('You have already rated this visit');
    return this.get(id, actor);
  },
};
