import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { crudRepository, searchFilter } from '../../infra/crud-repository.js';
import { branchService } from '../branches/index.js';
import { TechnicianModel, type Technician } from './technician.model.js';
import type {
  CreateTechnicianInput,
  ListTechniciansQuery,
  TechnicianDto,
  UpdateTechnicianInput,
} from './home-collection.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string };

const repository = crudRepository(TechnicianModel, {
  sort: { name: 1 },
  populate: [{ path: 'branchId', select: 'name' }],
});

export function toTechnicianDto(t: Technician): TechnicianDto {
  return {
    id: t._id.toString(),
    name: t.name,
    phone: t.phone,
    employeeCode: t.employeeCode,
    branch: toRef(t.branchId as Ref),
    schedule: t.schedule.map(({ day, start, end }) => ({ day, start, end })),
    leaves: t.leaves
      .map(({ date, reason }) => ({ date, ...(reason && { reason }) }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    isActive: t.isActive,
    createdAt: t.createdAt.toISOString(),
  };
}

async function assertCodeFree(code: string, exceptId?: string) {
  if (await repository.exists({ employeeCode: code, ...(exceptId && { _id: { $ne: exceptId } }) })) {
    throw AppError.conflict('Another technician has this employee code');
  }
}

/**
 * Technicians used to have a sign-in (userId, unique). Databases created then still carry that
 * unique index, which would make every second technician without a login clash: drop it once.
 */
let legacyIndexChecked = false;
async function dropLegacyLoginIndex() {
  if (legacyIndexChecked) return;
  legacyIndexChecked = true;
  await TechnicianModel.collection.dropIndex('userId_1').catch(() => undefined);
}

export const technicianService = {
  async list({ page, limit, branchId, isActive, search }: ListTechniciansQuery) {
    const { items, total } = await repository.list(
      { ...searchFilter(search, ['name', 'employeeCode', 'phone']), branchId, isActive },
      { page, limit },
    );
    return { items: items.map(toTechnicianDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getRaw(id: string) {
    const t = await repository.findById(id);
    if (!t) throw AppError.notFound('Technician not found');
    return t;
  },

  async getById(id: string) {
    return toTechnicianDto(await this.getRaw(id));
  },

  /** Active technicians of a branch, plain (for availability). */
  activeForBranch(branchId: string) {
    return TechnicianModel.find({ branchId, isActive: true }).lean<Technician[]>().exec();
  },

  async create(input: CreateTechnicianInput) {
    await dropLegacyLoginIndex();
    await branchService.assertAssignable(input.branchId);
    await assertCodeFree(input.employeeCode);
    const created = await repository.create({
      ...input,
      leaves: input.leaves ?? [],
    } as unknown as Partial<Technician>);
    return toTechnicianDto(created);
  },

  /** Returns the profile before and after, so the caller can release bookings it can no longer do. */
  async update(id: string, input: UpdateTechnicianInput) {
    const before = await this.getRaw(id);
    if (input.branchId) await branchService.assertAssignable(input.branchId);
    if (input.employeeCode) await assertCodeFree(input.employeeCode, id);
    const after = await repository.updateById(id, input as unknown as Partial<Technician>);
    if (!after) throw AppError.notFound('Technician not found');
    return { before, after };
  },
};
