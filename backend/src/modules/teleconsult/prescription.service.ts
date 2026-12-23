import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { hospitalToday } from '../../core/time/hospital-time.js';
import { appointmentService, type Appointment } from '../appointments/index.js';
import { diagnosticTestService } from '../diagnostics/index.js';
import { teleconsultNotify } from './notify.js';
import { renderPrescriptionPdf } from './prescription.pdf.js';
import {
  PrescriptionModel,
  type Consultation,
  type Prescription,
  type PrescriptionContent,
} from './teleconsult.model.js';
import { PRESCRIPTION_EDIT_HOURS } from './teleconsult.policy.js';
import { teleconsultService } from './teleconsult.service.js';
import type { PrescriptionDto, SavePrescriptionInput } from './teleconsult.validators.js';

/** What every prescription shows, from a video consultation or a hospital visit (the visits module). */
export function prescriptionDetails(
  p: PrescriptionContent,
  appointment: Appointment,
): Omit<
  PrescriptionDto,
  'id' | 'consultationId' | 'patientName' | 'version' | 'issuedAt' | 'updatedAt' | 'consultedAt'
> {
  const a = appointmentService.toDto(appointment);
  return {
    appointmentId: a.id,
    doctor: a.doctor,
    branch: a.branch,
    ...(a.forMember && { forMember: a.forMember }),
    diagnosis: p.diagnosis,
    ...(p.complaints && { complaints: p.complaints }),
    medicines: p.medicines.map((m) => ({
      name: m.name,
      dosage: m.dosage,
      frequency: m.frequency,
      duration: m.duration,
      ...(m.instructions && { instructions: m.instructions }),
    })),
    tests: p.tests.map((t) => ({
      ...(t.testId && { testId: t.testId.toString() }),
      name: t.name,
      ...(t.instructions && { instructions: t.instructions }),
    })),
    ...(p.advice && { advice: p.advice }),
    ...(p.followUpDate && { followUpDate: p.followUpDate }),
  };
}

/**
 * Ties the prescribed tests to the hospital's catalogue, so the patient can book them: those the
 * doctor picked from it, and those typed exactly as they are called there. Others stay as written.
 */
export async function linkTests(tests: SavePrescriptionInput['tests']) {
  const found = await diagnosticTestService.match(tests);
  return tests.map(({ name, instructions }, i) => ({
    ...(found[i] && { testId: found[i].id }),
    name: found[i]?.name ?? name,
    ...(instructions && { instructions }),
  }));
}

async function toDto(p: Prescription, c?: Pick<Consultation, 'startsAt'>): Promise<PrescriptionDto> {
  const a = await appointmentService.getRecord(p.appointmentId.toString());
  return {
    ...prescriptionDetails(p, a),
    id: p._id.toString(),
    consultationId: p.consultationId.toString(),
    patientName: p.patientName,
    version: p.version,
    issuedAt: p.issuedAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    consultedAt: (c?.startsAt ?? a.startsAt).toISOString(),
  };
}

/** Why the doctor can't write or change the prescription now, or undefined when they can. */
export function prescriptionLockReason(c: Pick<Consultation, 'status' | 'completedAt'>, now = new Date()) {
  if (c.status === 'in_progress') return undefined;
  if (c.status === 'completed') {
    const until = (c.completedAt?.getTime() ?? 0) + PRESCRIPTION_EDIT_HOURS * 3_600_000;
    return now.getTime() <= until
      ? undefined
      : `Prescriptions can be changed for ${PRESCRIPTION_EDIT_HOURS} hours after the consultation`;
  }
  return 'A prescription can be written once the consultation has started';
}

export const prescriptionService = {
  /** The consulting doctor writes (or amends) the prescription. */
  async save(id: string, actor: AuthUser, input: SavePrescriptionInput) {
    const { consultation: c, viewer } = await teleconsultService.forPrescription(id, actor);
    if (viewer.kind !== 'doctor')
      throw AppError.forbidden('Only the consulting doctor can write the prescription');
    const locked = prescriptionLockReason(c);
    if (locked) throw AppError.badRequest(locked);
    if (input.followUpDate && input.followUpDate < hospitalToday())
      throw AppError.badRequest('The follow-up date must be today or later');

    const a = await appointmentService.getRecord(c.appointmentId.toString());
    const fields = {
      diagnosis: input.diagnosis,
      complaints: input.complaints,
      medicines: input.medicines,
      tests: await linkTests(input.tests),
      advice: input.advice,
      followUpDate: input.followUpDate,
    };
    const unset = Object.fromEntries(
      Object.entries(fields)
        .filter(([, v]) => v === undefined)
        .map(([k]) => [k, 1]),
    );
    const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    const existing = await PrescriptionModel.findOne({ consultationId: c._id }).lean<Prescription>().exec();
    const saved = existing
      ? await PrescriptionModel.findByIdAndUpdate(
          existing._id,
          { $set: set, ...(Object.keys(unset).length && { $unset: unset }), $inc: { version: 1 } },
          { returnDocument: 'after', runValidators: true },
        )
          .lean<Prescription>()
          .exec()
      : (
          await PrescriptionModel.create({
            ...set,
            consultationId: c._id,
            appointmentId: c.appointmentId,
            patientId: c.patientId,
            doctorId: c.doctorId,
            patientName: a.forPerson?.name ?? appointmentService.toDto(a).patient.name,
            issuedAt: new Date(),
          })
        ).toObject();
    // On the booking too, where the follow-up price is worked out.
    await appointmentService.setPrescribed(c.appointmentId.toString(), input.followUpDate);
    // The patient hears about a new prescription, and about changes made after the consultation.
    if (!existing || c.status === 'completed')
      await teleconsultService.notifyLater(c, (n) => teleconsultNotify.prescription(c, n, Boolean(existing)));
    return toDto(saved!, c);
  },

  async get(id: string, actor: AuthUser) {
    const { consultation: c } = await teleconsultService.forPrescription(id, actor);
    const p = await PrescriptionModel.findOne({ consultationId: c._id }).lean<Prescription>().exec();
    if (!p) throw AppError.notFound('No prescription has been issued for this consultation yet');
    return toDto(p, c);
  },

  async pdf(id: string, actor: AuthUser) {
    const dto = await this.get(id, actor);
    const { consultation: c } = await teleconsultService.forPrescription(id, actor);
    const a = await appointmentService.getRecord(c.appointmentId.toString());
    return {
      fileName: `prescription-${dto.consultedAt.slice(0, 10)}.pdf`,
      pdf: await renderPrescriptionPdf(dto, appointmentService.toDto(a)),
    };
  },

  /** Every prescription issued to a patient by video. The visits module lists them with its own. */
  issuedTo: (patientId: string) =>
    PrescriptionModel.find({ patientId: new Types.ObjectId(patientId) })
      .lean<Prescription[]>()
      .exec(),
  toDto: (p: Prescription) => toDto(p),
};
