import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { hospitalWeekday } from '../../core/time/hospital-time.js';
import { searchFilter } from '../../infra/crud-repository.js';
import { imageExtension, storage } from '../../infra/storage.js';
import { branchService } from '../branches/index.js';
import { departmentService } from '../departments/index.js';
import { userService } from '../users/index.js';
import type { Doctor } from './doctor.model.js';
import { doctorRepository } from './doctor.repository.js';
import { homeHoursProblem } from './doctor.validators.js';
import type {
  CreateDoctorInput,
  DoctorDto,
  ListDoctorsQuery,
  UpdateDoctorInput,
} from './doctor.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string };

type DeactivatedListener = (doctor: DoctorDto) => Promise<void>;
const deactivatedListeners: DeactivatedListener[] = [];

/** Told when a doctor is switched off. The appointments module listens, so doctors never imports it. */
export function onDoctorDeactivated(listener: DeactivatedListener) {
  deactivatedListeners.push(listener);
}

export const toDoctorDto = (d: Doctor): DoctorDto => ({
  id: d._id.toString(),
  name: d.name,
  ...(d.email && { email: d.email }),
  ...(d.phone && { phone: d.phone }),
  branch: toRef(d.branchId as Ref),
  department: toRef(d.departmentId as Ref),
  qualification: d.qualification,
  ...(d.specialization && { specialization: d.specialization }),
  experienceYears: d.experienceYears,
  consultationFee: d.consultationFee,
  slotMinutes: d.slotMinutes,
  schedule: d.schedule.map(({ day, start, end }) => ({ day, start, end })),
  ...(d.bio && { bio: d.bio }),
  ...(d.photo && { photoUrl: d.photo.url }),
  offersVideo: d.offersVideo ?? false,
  offersHomeVisit: d.offersHomeVisit ?? false,
  homeVisitSchedule: (d.homeVisitSchedule ?? []).map(({ day, start, end }) => ({ day, start, end })),
  ...(typeof d.homeVisitFee === 'number' && { homeVisitFee: d.homeVisitFee }),
  ...(d.userId && { userId: d.userId.toString() }),
  isActive: d.isActive,
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.updatedAt.toISOString(),
});

async function assertReferences(input: { branchId?: string; departmentId?: string; userId?: string | null }) {
  if (input.branchId) await branchService.assertAssignable(input.branchId);
  if (input.departmentId) await departmentService.assertAssignable(input.departmentId);
  if (input.userId) {
    const account = await userService.getById(input.userId).catch(() => null);
    if (!account || account.role === 'patient' || !account.isActive)
      throw AppError.badRequest('Link an active staff account (admin panel) to the doctor');
    const taken = await doctorRepository.findOne({ userId: input.userId });
    if (taken) throw AppError.conflict(`This account is already linked to ${taken.name}`);
  }
}

export const doctorService = {
  async list({
    page,
    limit,
    search,
    isActive,
    branchId,
    departmentId,
    departmentIds,
    offersVideo,
    offersHomeVisit,
    availableOn,
  }: ListDoctorsQuery) {
    const departments = [...new Set([...(departmentId ? [departmentId] : []), ...(departmentIds ?? [])])];
    const matches = search && [
      searchFilter(search, ['name', 'qualification', 'specialization']),
      { departmentId: { $in: await departmentService.idsMatching(search) } },
    ];
    const { items, total } = await doctorRepository.list(
      {
        ...(matches && { $or: matches }),
        isActive,
        branchId,
        ...(offersVideo !== undefined && { offersVideo: offersVideo ? true : { $ne: true } }),
        ...(offersHomeVisit !== undefined && { offersHomeVisit: offersHomeVisit ? true : { $ne: true } }),
        ...(departments.length && { departmentId: { $in: departments } }),
        ...(availableOn && { 'schedule.day': hospitalWeekday(availableOn) }),
      },
      { page, limit },
    );
    return { items: items.map(toDoctorDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const doctor = await doctorRepository.findById(id);
    if (!doctor || (activeOnly && !doctor.isActive)) throw AppError.notFound('Doctor not found');
    return toDoctorDto(doctor);
  },

  async create(input: CreateDoctorInput) {
    await assertReferences(input);
    return toDoctorDto(await doctorRepository.create(input as unknown as Partial<Doctor>));
  },

  async update(id: string, input: UpdateDoctorInput) {
    const current = await doctorRepository.findById(id);
    if (!current) throw AppError.notFound('Doctor not found');
    // Either side may change: checked against what the other one will be.
    const hoursProblem = homeHoursProblem(
      input.schedule ?? current.schedule,
      input.homeVisitSchedule ?? current.homeVisitSchedule ?? [],
    );
    if (hoursProblem) throw AppError.badRequest(hoursProblem);
    // Re-linking the same account is not a conflict.
    await assertReferences({
      ...input,
      userId: input.userId && input.userId === current.userId?.toString() ? undefined : input.userId,
    });
    const doctor = await doctorRepository.updateById(id, input as unknown as Partial<Doctor>);
    if (!doctor) throw AppError.notFound('Doctor not found');
    const dto = toDoctorDto(doctor);
    if (current.isActive && !doctor.isActive)
      for (const listener of deactivatedListeners) await listener(dto);
    return dto;
  },

  /** Replaces the doctor's photo; the old file is deleted once the new one is saved. */
  async setPhoto(id: string, file: { buffer: Buffer } | undefined) {
    if (!file) throw AppError.badRequest('Attach a photo');
    const extension = imageExtension(file.buffer);
    if (!extension) throw AppError.badRequest('Upload a JPG, PNG or WebP image');

    const existing = await doctorRepository.findById(id);
    if (!existing) throw AppError.notFound('Doctor not found');

    const photo = await storage.savePublicImage(file.buffer, {
      folder: 'doctors',
      extension,
    });
    const doctor = await doctorRepository.updateById(id, { photo } as Partial<Doctor>);
    if (!doctor) {
      await storage.removePublicImage(photo);
      throw AppError.notFound('Doctor not found');
    }
    if (existing.photo) await storage.removePublicImage(existing.photo).catch(() => undefined);
    return toDoctorDto(doctor);
  },

  async removePhoto(id: string) {
    const existing = await doctorRepository.findById(id);
    if (!existing) throw AppError.notFound('Doctor not found');
    if (!existing.photo) return toDoctorDto(existing);
    const doctor = await doctorRepository.updateById(id, {
      $unset: { photo: 1 },
    } as unknown as Partial<Doctor>);
    await storage.removePublicImage(existing.photo).catch(() => undefined);
    return toDoctorDto(doctor!);
  },

  /** For booking: the doctor's raw schedule data, only if they can take appointments. */
  async getBookable(id: string) {
    const doctor = await doctorRepository.findById(id);
    if (!doctor?.isActive) throw AppError.notFound('Doctor not found');
    return toDoctorDto(doctor);
  },

  async workingOn(day: number, branchId?: string) {
    const doctors = await doctorRepository.findWorkingOn(day, branchId);
    return doctors.map((d) => ({
      id: d._id.toString(),
      name: d.name,
      department: toRef(d.departmentId as unknown as Ref),
      schedule: d.schedule.filter((w) => w.day === day).map(({ start, end }) => ({ start, end })),
    }));
  },

  countActive: (branchId?: string) => doctorRepository.countActive(branchId),

  /** The doctor a staff account signs in as (video consultations), or null. */
  async findByUserId(userId: string) {
    const doctor = await doctorRepository.findOne({ userId });
    return doctor ? toDoctorDto(doctor) : null;
  },

  /** For notifications: a doctor's linked account and email (raw ids, no populate needed). */
  async contact(id: string) {
    const doctor = await doctorRepository.findById(id);
    if (!doctor) return null;
    return { name: doctor.name, email: doctor.email, userId: doctor.userId?.toString() };
  },
};
