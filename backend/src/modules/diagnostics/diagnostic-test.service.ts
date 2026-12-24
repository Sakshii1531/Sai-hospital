import type { SortOrder, Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { escapeRegex, searchFilter } from '../../infra/crud-repository.js';
import { branchService } from '../branches/index.js';
import { DiagnosticTestModel, type DiagnosticTest, type IncludedTest } from './diagnostic-test.model.js';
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
  isPackage: t.isPackage ?? false,
  featured: t.featured ?? false,
  ...(t.isPackage &&
    t.includes && {
      includes: t.includes.map((i) => ({
        id: i.testId.toString(),
        name: i.name,
        code: i.code,
        ...(i.sampleType && { sampleType: i.sampleType }),
        ...(i.fastingHours && { fastingHours: i.fastingHours }),
      })),
    }),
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

const DEFAULT_SAMPLE = 'Blood';
const toIncluded = (t: DiagnosticTest): IncludedTest => ({
  testId: t._id,
  name: t.name,
  code: t.code,
  ...(t.sampleType && { sampleType: t.sampleType }),
  ...(t.fastingHours && { fastingHours: t.fastingHours }),
});

/** What a package takes from its tests: their sample types, the longest report time and fasting. */
function derived(tests: Pick<DiagnosticTest, 'sampleType' | 'turnaroundHours' | 'fastingHours'>[]) {
  const types = [...new Set(tests.map((t) => t.sampleType?.trim() || DEFAULT_SAMPLE))];
  return {
    sampleType: types.join(', '),
    turnaroundHours: Math.max(0, ...tests.map((t) => t.turnaroundHours)),
    fastingHours: Math.max(0, ...tests.map((t) => t.fastingHours ?? 0)),
  };
}

/**
 * Checks a package's tests against what it offers (its branches, home collection) and works out
 * what it takes from them. Throws naming the tests that don't fit, so the admin can fix it.
 */
async function resolvePackage(p: {
  includedTestIds: string[];
  branchIds: string[];
  homeCollection: boolean;
  exceptId?: string;
}) {
  const tests = await DiagnosticTestModel.find({ _id: { $in: p.includedTestIds } })
    .lean<DiagnosticTest[]>()
    .exec();
  const byId = new Map(tests.map((t) => [t._id.toString(), t]));
  const missing = p.includedTestIds.filter((id) => !byId.has(id));
  if (missing.length) throw AppError.badRequest('Some tests were not found', { includedTestIds: missing });
  const ordered = p.includedTestIds.map((id) => byId.get(id)!);
  const nested = ordered.filter((t) => t.isPackage || t._id.toString() === p.exceptId);
  if (nested.length)
    throw AppError.badRequest(
      `A package can't include another package: ${nested.map((t) => t.name).join(', ')}`,
    );
  const inactive = ordered.filter((t) => !t.isActive);
  if (inactive.length)
    throw AppError.badRequest(`These tests are switched off: ${inactive.map((t) => t.name).join(', ')}`);
  for (const branchId of p.branchIds) {
    const notThere = ordered.filter((t) => !t.branchIds.some((b) => b.toString() === branchId));
    if (notThere.length) {
      const branch = await branchService.getById(branchId).catch(() => null);
      throw AppError.badRequest(
        `${notThere.map((t) => t.name).join(', ')} ${notThere.length === 1 ? 'is' : 'are'} not offered at ${branch?.name ?? 'one of the chosen branches'}: offer ${notThere.length === 1 ? 'it' : 'them'} there first, or leave that branch out`,
        { branchIds: [branchId] },
      );
    }
  }
  if (p.homeCollection) {
    const notAtHome = ordered.filter((t) => !t.homeCollection);
    if (notAtHome.length)
      throw AppError.badRequest(
        `Home collection can't be offered: ${notAtHome.map((t) => t.name).join(', ')} ${notAtHome.length === 1 ? 'is' : 'are'} not collected at home`,
        { homeCollection: true },
      );
  }
  return { includes: ordered.map(toIncluded), ...derived(ordered) };
}

/** After a single test changed: the packages with it show its new details (name, sample...). */
async function refreshPackagesWith(testId: Types.ObjectId) {
  const packages = await DiagnosticTestModel.find({ isPackage: true, 'includes.testId': testId })
    .lean<DiagnosticTest[]>()
    .exec();
  for (const p of packages) {
    const ids = (p.includes ?? []).map((i) => i.testId);
    const tests = await DiagnosticTestModel.find({ _id: { $in: ids } })
      .lean<DiagnosticTest[]>()
      .exec();
    const byId = new Map(tests.map((t) => [t._id.toString(), t]));
    const current = ids.flatMap((id) => byId.get(id.toString()) ?? []);
    const { sampleType, turnaroundHours } = derived(current);
    await DiagnosticTestModel.updateOne(
      { _id: p._id },
      { $set: { includes: current.map(toIncluded), sampleType, turnaroundHours } },
    ).exec();
  }
}

/** A package and, separately, a test it already includes: paid twice for one test. */
function assertNoOverlap(tests: DiagnosticTest[]) {
  const singles = new Map(tests.filter((t) => !t.isPackage).map((t) => [t._id.toString(), t]));
  for (const p of tests.filter((t) => t.isPackage)) {
    const twice = (p.includes ?? []).filter((i) => singles.has(i.testId.toString()));
    if (twice.length)
      throw AppError.badRequest(
        `${twice.map((i) => i.name).join(', ')} ${twice.length === 1 ? 'is' : 'are'} already part of ${p.name}: remove ${twice.length === 1 ? 'it' : 'them'} from your selection`,
        { testIds: twice.map((i) => i.testId.toString()) },
      );
  }
}

/**
 * Packages in an order whose tests are no longer all available (switched off, not at the
 * branch, or not collected at home): named, so the patient can pick something else.
 */
async function assertPackagesAvailable(tests: DiagnosticTest[], branchId: string, { atHome = false } = {}) {
  const packages = tests.filter((t) => t.isPackage);
  if (!packages.length) return;
  const ids = packages.flatMap((p) => (p.includes ?? []).map((i) => i.testId));
  const parts = await DiagnosticTestModel.find({ _id: { $in: ids } })
    .lean<DiagnosticTest[]>()
    .exec();
  const ok = new Set(
    parts
      .filter(
        (t) =>
          t.isActive && t.branchIds.some((b) => b.toString() === branchId) && (!atHome || t.homeCollection),
      )
      .map((t) => t._id.toString()),
  );
  const broken = packages.filter((p) => (p.includes ?? []).some((i) => !ok.has(i.testId.toString())));
  if (broken.length)
    throw AppError.badRequest(
      `${broken.map((p) => p.name).join(', ')} ${broken.length === 1 ? 'is' : 'are'} not available ${atHome ? 'for home collection ' : ''}right now: please choose the tests on their own`,
      { testIds: broken.map((p) => p._id.toString()) },
    );
}

/** Name and id settle ties, so a test is never repeated or skipped from one page to the next. */
const SORTS: Record<NonNullable<ListDiagnosticTestsQuery['sort']>, Record<string, SortOrder>> = {
  price_asc: { price: 1, name: 1, _id: 1 },
  price_desc: { price: -1, name: 1, _id: 1 },
  fastest: { turnaroundHours: 1, name: 1, _id: 1 },
};

export const diagnosticTestService = {
  async list({
    page,
    limit,
    search,
    isActive,
    category,
    branchId,
    homeCollection,
    fasting,
    sort,
    ids,
    kind,
    featured,
  }: ListDiagnosticTestsQuery) {
    const { items, total } = await diagnosticTestRepository.list(
      {
        ...searchFilter(search, ['name', 'code']),
        isActive,
        category: category ? new RegExp(`^${escapeRegex(category)}$`, 'i') : undefined,
        branchIds: branchId,
        // Older tests have no homeCollection: not collected at home.
        homeCollection: homeCollection === false ? { $ne: true } : homeCollection,
        ...(fasting !== undefined && { fastingHours: fasting ? { $gt: 0 } : { $not: { $gt: 0 } } }),
        ...(ids && { _id: { $in: ids } }),
        ...(kind === 'package' && { isPackage: true }),
        // Older tests have no isPackage.
        ...(kind === 'test' && { isPackage: { $ne: true } }),
        ...(featured !== undefined && { featured: featured ? true : { $ne: true } }),
      },
      { page, limit },
      sort && SORTS[sort],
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
    const { includedTestIds, isPackage, ...fields } = input;
    const extra = isPackage
      ? await (async () => {
          const resolved = await resolvePackage({
            includedTestIds: includedTestIds!,
            branchIds: input.branchIds,
            homeCollection: input.homeCollection ?? false,
          });
          return {
            isPackage: true,
            includes: resolved.includes,
            sampleType: resolved.sampleType,
            turnaroundHours: input.turnaroundHours ?? resolved.turnaroundHours,
            // The admin's own fasting time wins; otherwise the longest of the tests.
            ...(input.fastingHours === undefined &&
              resolved.fastingHours > 0 && { fastingHours: resolved.fastingHours }),
          };
        })()
      : {};
    return toDiagnosticTestDto(
      await diagnosticTestRepository.create({ ...fields, ...extra } as unknown as Partial<DiagnosticTest>),
    );
  },

  async update(id: string, input: UpdateDiagnosticTestInput) {
    await validate(input, id);
    const existing = await DiagnosticTestModel.findById(id).lean<DiagnosticTest>().exec();
    if (!existing) throw AppError.notFound('Test not found');
    const { includedTestIds, ...fields } = input;
    let extra: Record<string, unknown> = {};
    if (existing.isPackage) {
      // Its tests, branches and home collection must still fit together.
      if (
        includedTestIds ||
        input.branchIds ||
        input.homeCollection !== undefined ||
        input.fastingHours === null
      ) {
        const resolved = await resolvePackage({
          includedTestIds: includedTestIds ?? (existing.includes ?? []).map((i) => i.testId.toString()),
          branchIds: input.branchIds ?? existing.branchIds.map(String),
          homeCollection: input.homeCollection ?? existing.homeCollection,
          exceptId: id,
        });
        extra = {
          includes: resolved.includes,
          sampleType: resolved.sampleType,
          ...(input.turnaroundHours === undefined && { turnaroundHours: resolved.turnaroundHours }),
          ...(input.fastingHours === null && { fastingHours: resolved.fastingHours }),
        };
      }
      // The sample types come from its tests.
      delete (fields as { sampleType?: string }).sampleType;
    } else if (includedTestIds) {
      throw AppError.badRequest('Only packages include other tests');
    }
    const test = await diagnosticTestRepository.updateById(id, {
      ...fields,
      ...extra,
    } as unknown as Partial<DiagnosticTest>);
    if (!test) throw AppError.notFound('Test not found');
    if (!existing.isPackage) await refreshPackagesWith(existing._id);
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
        ...wanted
          .filter((w) => !w.testId)
          .flatMap(({ name }) => [{ name: exactly(name) }, { code: exactly(name) }]),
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
    const ordered = ids.map((id) => byId.get(id)!);
    assertNoOverlap(ordered);
    await assertPackagesAvailable(ordered, branchId, { atHome: true });
    return ordered;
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
    const ordered = ids.map((id) => byId.get(id)!);
    assertNoOverlap(ordered);
    await assertPackagesAvailable(ordered, branchId);
    return ordered;
  },
};
