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
  ...(t.fastingHours && { fastingHours: t.fastingHours }),
  homeCollection: t.homeCollection ?? false,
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
  async list({ page, limit, search, isActive, category, branchId, homeCollection, ids }: ListDiagnosticTestsQuery) {
    const { items, total } = await diagnosticTestRepository.list(
      {
        ...searchFilter(search, ['name', 'code']),
        isActive,
        category: category ? new RegExp(`^${escapeRegex(category)}$`, 'i') : undefined,
        branchIds: branchId,
        homeCollection,
        ...(ids && { _id: { $in: ids } }),
      },
      { page, limit },
    );
    return { items: items.map(toDiagnosticTestDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** The catalogue's current preparation instructions of these tests, by id (those that have any). */
  async preparations(ids: string[]) {
    const tests = await DiagnosticTestModel.find({ _id: { $in: ids }, preparation: { $nin: [null, ''] } })
      .select('preparation')
      .lean<Pick<DiagnosticTest, '_id' | 'preparation'>[]>()
      .exec();
    return new Map(tests.map((t) => [t._id.toString(), t.preparation!]));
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

  /**
   * The catalogue test each prescribed test stands for, by its id or else by its exact name or code
   * (any case), or undefined when the hospital doesn't have it.
   */
  async match(wanted: { testId?: string; name: string }[]) {
    if (!wanted.length) return [];
    const exactly = (text: string) => new RegExp(`^${escapeRegex(text.trim())}$`, 'i');
    const tests = await DiagnosticTestModel.find({
      isActive: true,
      $or: [
        { _id: { $in: wanted.flatMap((w) => w.testId ?? []) } },
        ...wanted.filter((w) => !w.testId).flatMap(({ name }) => [{ name: exactly(name) }, { code: exactly(name) }]),
      ],
    })
      .lean<DiagnosticTest[]>()
      .exec();
    return wanted.map((w) => {
      const name = w.name.trim().toLowerCase();
      const test = w.testId
        ? tests.find((t) => t._id.toString() === w.testId)
        : tests.find((t) => t.name.toLowerCase() === name || t.code.toLowerCase() === name);
      return test && { id: test._id, name: test.name };
    });
  },

  /**
   * Tests for a home collection booking: active, offered at the branch serving the address, and
   * collectable at home. Throws listing the tests that are not, so the patient can drop them.
   */
  async homeCollectable(ids: string[], branchId: string) {
    const tests = await DiagnosticTestModel.find({ _id: { $in: ids } })
      .lean<DiagnosticTest[]>()
      .exec();
    const byId = new Map(tests.map((t) => [t._id.toString(), t]));
    const unavailable = ids.filter((id) => {
      const t = byId.get(id);
      return !t || !t.isActive || !t.branchIds.some((b) => b.toString() === branchId);
    });
    if (unavailable.length)
      throw AppError.badRequest('Some tests are not offered in your area', { testIds: unavailable });
    const notAtHome = ids.filter((id) => !byId.get(id)!.homeCollection);
    if (notAtHome.length)
      throw AppError.badRequest(
        `Home collection is not available for: ${notAtHome.map((id) => byId.get(id)!.name).join(', ')}. Book a hospital visit for ${notAtHome.length === 1 ? 'it' : 'them'}.`,
        { testIds: notAtHome },
      );
    return ids.map((id) => byId.get(id)!);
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
