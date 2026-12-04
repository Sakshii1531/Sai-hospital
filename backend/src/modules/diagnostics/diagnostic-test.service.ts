import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { escapeRegex, searchFilter } from '../../infra/crud-repository.js';
import { branchService } from '../branches/index.js';
import { DiagnosticTestModel, type DiagnosticTest } from './diagnostic-test.model.js';
import { diagnosticTestRepository } from './diagnostic-test.repository.js';
import type {
  CreateDiagnosticTestInput,
  DiagnosticTestDto,
  ListDiagnosticTestsQuery,
  UpdateDiagnosticTestInput,
} from './diagnostic-test.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string };

export const toDiagnosticTestDto = (t: DiagnosticTest): DiagnosticTestDto => ({
  id: t._id.toString(),
  name: t.name,
  code: t.code,
  category: t.category,
  ...(t.description && { description: t.description }),
  ...(t.sampleType && { sampleType: t.sampleType }),
  ...(t.preparation && { preparation: t.preparation }),
  turnaroundHours: t.turnaroundHours,
  price: t.price,
  branches: (t.branchIds as Ref[]).map(toRef),
  isActive: t.isActive,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});

async function validate(input: { code?: string; branchIds?: string[] }, exceptId?: string) {
  if (
    input.code &&
    (await diagnosticTestRepository.exists({ code: input.code, ...(exceptId && { _id: { $ne: exceptId } }) }))
  ) {
    throw AppError.conflict('A test with this code already exists');
  }
  for (const branchId of input.branchIds ?? []) await branchService.assertAssignable(branchId);
}

export const diagnosticTestService = {
  async list({ page, limit, search, isActive, category, branchId }: ListDiagnosticTestsQuery) {
    const { items, total } = await diagnosticTestRepository.list(
      {
        ...searchFilter(search, ['name', 'code']),
        isActive,
        category: category ? new RegExp(`^${escapeRegex(category)}$`, 'i') : undefined,
        branchIds: branchId,
      },
      { page, limit },
    );
    return { items: items.map(toDiagnosticTestDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const test = await diagnosticTestRepository.findById(id);
    if (!test || (activeOnly && !test.isActive)) throw AppError.notFound('Test not found');
    return toDiagnosticTestDto(test);
  },

  categories: (activeOnly: boolean) => diagnosticTestRepository.categories(activeOnly),

  async create(input: CreateDiagnosticTestInput) {
    await validate(input);
    return toDiagnosticTestDto(
      await diagnosticTestRepository.create(input as unknown as Partial<DiagnosticTest>),
    );
  },

  async update(id: string, input: UpdateDiagnosticTestInput) {
    await validate(input, id);
    const test = await diagnosticTestRepository.updateById(id, input as unknown as Partial<DiagnosticTest>);
    if (!test) throw AppError.notFound('Test not found');
    return toDiagnosticTestDto(test);
  },

  /** Active tests offered at a branch, in the order requested. Throws if any is missing. */
  async orderable(ids: string[], branchId: string) {
    const tests = await DiagnosticTestModel.find({ _id: { $in: ids }, isActive: true, branchIds: branchId })
      .lean<DiagnosticTest[]>()
      .exec();
    const byId = new Map(tests.map((t) => [t._id.toString(), t]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length)
      throw AppError.badRequest('Some tests are not available at this branch', { testIds: missing });
    return ids.map((id) => byId.get(id)!);
  },
};
