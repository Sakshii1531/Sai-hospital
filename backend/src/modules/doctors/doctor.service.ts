import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { searchFilter } from '../../infra/crud-repository.js';
import { storage } from '../../infra/storage.js';
import { branchService } from '../branches/index.js';
import { departmentService } from '../departments/index.js';
import type { Doctor } from './doctor.model.js';
import { doctorRepository } from './doctor.repository.js';
import type {
  CreateDoctorInput,
  DoctorDto,
  ListDoctorsQuery,
  UpdateDoctorInput,
} from './doctor.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string };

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
  isActive: d.isActive,
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.updatedAt.toISOString(),
});

/** Accepted photo formats, recognised by their first bytes (not the name or declared type). */
const PHOTO_TYPES = [
  { extension: '.jpg', matches: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    extension: '.png',
    matches: (b: Buffer) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  },
  {
    extension: '.webp',
    matches: (b: Buffer) =>
      b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

async function assertReferences(input: { branchId?: string; departmentId?: string }) {
  if (input.branchId) await branchService.assertAssignable(input.branchId);
  if (input.departmentId) await departmentService.assertAssignable(input.departmentId);
}

export const doctorService = {
  async list({ page, limit, search, isActive, branchId, departmentId }: ListDoctorsQuery) {
    const { items, total } = await doctorRepository.list(
      {
        ...searchFilter(search, ['name', 'qualification', 'specialization']),
        isActive,
        branchId,
        departmentId,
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
    await assertReferences(input);
    const doctor = await doctorRepository.updateById(id, input as unknown as Partial<Doctor>);
    if (!doctor) throw AppError.notFound('Doctor not found');
    return toDoctorDto(doctor);
  },

  /** Replaces the doctor's photo; the old file is deleted once the new one is saved. */
  async setPhoto(id: string, file: { buffer: Buffer } | undefined) {
    if (!file) throw AppError.badRequest('Attach a photo');
    const type = PHOTO_TYPES.find((t) => t.matches(file.buffer));
    if (!type) throw AppError.badRequest('Upload a JPG, PNG or WebP image');

    const existing = await doctorRepository.findById(id);
    if (!existing) throw AppError.notFound('Doctor not found');

    const photo = await storage.savePublicImage(file.buffer, {
      folder: 'doctors',
      extension: type.extension,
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
};
