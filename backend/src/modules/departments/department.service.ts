import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { escapeRegex, searchFilter } from '../../infra/crud-repository.js';
import type { Department } from './department.model.js';
import { departmentRepository } from './department.repository.js';
import type {
  CreateDepartmentInput,
  DepartmentDto,
  ListDepartmentsQuery,
  UpdateDepartmentInput,
} from './department.validators.js';

export const toDepartmentDto = (d: Department): DepartmentDto => ({
  id: d._id.toString(),
  name: d.name,
  ...(d.description && { description: d.description }),
  isActive: d.isActive,
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.updatedAt.toISOString(),
});

async function assertUniqueName(name: string | undefined, exceptId?: string) {
  if (!name) return;
  const filter = {
    name: new RegExp(`^${escapeRegex(name)}$`, 'i'),
    ...(exceptId && { _id: { $ne: exceptId } }),
  };
  if (await departmentRepository.exists(filter))
    throw AppError.conflict('A department with this name already exists');
}

export const departmentService = {
  async list({ page, limit, search, isActive }: ListDepartmentsQuery) {
    const { items, total } = await departmentRepository.list(
      { ...searchFilter(search, ['name']), isActive },
      { page, limit },
    );
    return { items: items.map(toDepartmentDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** Departments whose name contains the text, for searches that also match a speciality. */
  idsMatching(search: string) {
    return departmentRepository.idsWhere(searchFilter(search, ['name']));
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const department = await departmentRepository.findById(id);
    if (!department || (activeOnly && !department.isActive)) throw AppError.notFound('Department not found');
    return toDepartmentDto(department);
  },

  async assertAssignable(id: string) {
    const department = await departmentRepository.findById(id);
    if (!department?.isActive) throw AppError.badRequest('Department does not exist or is inactive');
  },

  async create(input: CreateDepartmentInput) {
    await assertUniqueName(input.name);
    return toDepartmentDto(await departmentRepository.create(input));
  },

  async update(id: string, input: UpdateDepartmentInput) {
    await assertUniqueName(input.name, id);
    const department = await departmentRepository.updateById(id, input);
    if (!department) throw AppError.notFound('Department not found');
    return toDepartmentDto(department);
  },
};
