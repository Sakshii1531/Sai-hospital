import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { escapeRegex, searchFilter } from '../../infra/crud-repository.js';
import { normalizeBenefits } from './benefits.js';
import type { MembershipPlan } from './membership-plan.model.js';
import { membershipPlanRepository } from './membership-plan.repository.js';
import type {
  CreateMembershipPlanInput,
  ListMembershipPlansQuery,
  MembershipPlanDto,
  UpdateMembershipPlanInput,
} from './membership-plan.validators.js';

/**
 * Plan names are shown as titles: each word starts with a capital ("gold plus" → "Gold Plus").
 * The rest of each word is kept as typed, so acronyms such as "VIP" stay intact.
 */
export const capitalizeWords = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toLocaleUpperCase('en-IN') + word.slice(1))
    .join(' ');

export const toMembershipPlanDto = (p: MembershipPlan): MembershipPlanDto => ({
  id: p._id.toString(),
  name: p.name,
  price: p.price,
  validityDays: p.validityDays,
  benefits: normalizeBenefits(p.benefits ?? []),
  isActive: p.isActive,
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

async function assertUniqueName(name: string | undefined, exceptId?: string) {
  if (!name) return;
  const filter = {
    name: new RegExp(`^${escapeRegex(name)}$`, 'i'),
    ...(exceptId && { _id: { $ne: exceptId } }),
  };
  if (await membershipPlanRepository.exists(filter))
    throw AppError.conflict('A plan with this name already exists');
}

export const membershipPlanService = {
  async list({ page, limit, search, isActive }: ListMembershipPlansQuery) {
    const { items, total } = await membershipPlanRepository.list(
      { ...searchFilter(search, ['name']), isActive },
      { page, limit },
    );
    return { items: items.map(toMembershipPlanDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const plan = await membershipPlanRepository.findById(id);
    if (!plan || (activeOnly && !plan.isActive)) throw AppError.notFound('Plan not found');
    return toMembershipPlanDto(plan);
  },

  async create(input: CreateMembershipPlanInput) {
    const name = capitalizeWords(input.name);
    await assertUniqueName(name);
    return toMembershipPlanDto(
      await membershipPlanRepository.create({
        ...input,
        name,
        benefits: normalizeBenefits(input.benefits),
      }),
    );
  },

  async update(id: string, input: UpdateMembershipPlanInput) {
    const name = input.name === undefined ? undefined : capitalizeWords(input.name);
    await assertUniqueName(name, id);
    const plan = await membershipPlanRepository.updateById(id, {
      ...input,
      ...(name && { name }),
      ...(input.benefits && { benefits: normalizeBenefits(input.benefits) }),
    });
    if (!plan) throw AppError.notFound('Plan not found');
    return toMembershipPlanDto(plan);
  },
};
