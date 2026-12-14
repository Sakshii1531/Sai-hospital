import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { searchFilter } from '../../infra/crud-repository.js';
import type { Branch } from './branch.model.js';
import { branchRepository } from './branch.repository.js';
import type {
  BranchDto,
  CreateBranchInput,
  ListBranchesQuery,
  UpdateBranchInput,
} from './branch.validators.js';

export const toBranchDto = (b: Branch): BranchDto => ({
  id: b._id.toString(),
  name: b.name,
  code: b.code,
  address: b.address,
  city: b.city,
  phone: b.phone,
  ...(b.timings && { timings: b.timings }),
  latitude: b.latitude ?? null,
  longitude: b.longitude ?? null,
  isPrimary: b.isPrimary ?? false,
  isActive: b.isActive,
  createdAt: b.createdAt.toISOString(),
  updatedAt: b.updatedAt.toISOString(),
});

async function assertUnique(input: { name?: string; code?: string }, exceptId?: string) {
  const or = [...(input.name ? [{ name: input.name }] : []), ...(input.code ? [{ code: input.code }] : [])];
  if (or.length === 0) return;
  const filter = { $or: or, ...(exceptId && { _id: { $ne: exceptId } }) };
  if (await branchRepository.exists(filter))
    throw AppError.conflict('A branch with this name or code already exists');
}

export const branchService = {
  async list({ page, limit, search, isActive }: ListBranchesQuery) {
    const { items, total } = await branchRepository.list(
      { ...searchFilter(search, ['name', 'code', 'city']), isActive },
      { page, limit },
    );
    return { items: items.map(toBranchDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const branch = await branchRepository.findById(id);
    if (!branch || (activeOnly && !branch.isActive)) throw AppError.notFound('Branch not found');
    return toBranchDto(branch);
  },

  /** For other modules: fails with 422 if the branch can't be assigned to. */
  async assertAssignable(id: string) {
    const branch = await branchRepository.findById(id);
    if (!branch?.isActive) throw AppError.badRequest('Branch does not exist or is inactive');
  },

  async create(input: CreateBranchInput) {
    await assertUnique(input);
    const branch = await branchRepository.create(input);
    if (branch.isPrimary) await branchRepository.clearOtherPrimaries(branch._id);
    return toBranchDto(branch);
  },

  async update(id: string, input: UpdateBranchInput) {
    await assertUnique(input, id);
    const branch = await branchRepository.updateById(id, input);
    if (!branch) throw AppError.notFound('Branch not found');
    if (input.isPrimary) await branchRepository.clearOtherPrimaries(branch._id);
    return toBranchDto(branch);
  },
};
