import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  amountSchema,
  isActiveQuerySchema,
  nameRefSchema,
  objectIdSchema,
  searchQuerySchema,
  titleSchema,
} from '../../core/http/schemas.js';

export const IncludedTestSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  sampleType: z.string().optional(),
  fastingHours: z.number().int().optional(),
});

export const DiagnosticTestSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  category: z.string(),
  description: z.string().optional(),
  sampleType: z.string().optional(),
  preparation: z.string().optional(),
  fastingHours: z.number().int().optional(),
  /** A technician can collect the sample at home. */
  homeCollection: z.boolean(),
  turnaroundHours: z.number().int(),
  price: z.number().int(),
  branches: z.array(nameRefSchema),
  /** A package: booked like one test, at one price; `includes` are its tests. */
  isPackage: z.boolean(),
  includes: z.array(IncludedTestSchema).optional(),
  /** Shown on the website's home page. */
  featured: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DiagnosticTestDto = z.infer<typeof DiagnosticTestSchema>;

/** The tests of a package: two or more single tests, each once. */
const includedTestIdsSchema = z
  .array(objectIdSchema)
  .min(2, 'Pick at least two tests for a package')
  .max(40)
  .refine((ids) => new Set(ids).size === ids.length, 'Each test may be included only once');

const testFieldsSchema = z.object({
  name: titleSchema(2, 150),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/, '2–20 letters, digits or dashes'),
  category: titleSchema(2, 60),
  description: z.string().trim().max(1000).optional(),
  sampleType: z.string().trim().max(60).optional(),
  preparation: z.string().trim().max(500).optional(),
  fastingHours: z.number().int().min(0).max(24).optional(),
  // No .default(): the update schema is this one made partial (see ARCHITECTURE.md).
  homeCollection: z.boolean().optional(),
  /** Show it in "Popular tests & packages" on the website's home page. */
  featured: z.boolean().optional(),
  /** Packages: worked out from their tests when left out (the longest of them). */
  turnaroundHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 30)
    .optional(),
  price: amountSchema,
  branchIds: z.array(objectIdSchema).min(1, 'Select at least one branch'),
  /** Packages only: the single tests it is made of. */
  includedTestIds: includedTestIdsSchema.optional(),
});

export const createDiagnosticTestSchema = testFieldsSchema
  .extend({
    /** A package of `includedTestIds`, booked like one test at its own price. Fixed once created. */
    isPackage: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.isPackage && !v.includedTestIds)
      ctx.addIssue({ code: 'custom', path: ['includedTestIds'], message: 'Pick the tests in this package' });
    if (!v.isPackage && v.includedTestIds)
      ctx.addIssue({
        code: 'custom',
        path: ['includedTestIds'],
        message: 'Only packages include other tests',
      });
    if (!v.isPackage && v.turnaroundHours === undefined)
      ctx.addIssue({ code: 'custom', path: ['turnaroundHours'], message: 'Enter the report time in hours' });
  });
export type CreateDiagnosticTestInput = z.infer<typeof createDiagnosticTestSchema>;

export const updateDiagnosticTestSchema = testFieldsSchema
  .partial()
  .extend({
    isActive: z.boolean().optional(),
    /** null: no time of its own (a package takes the longest of its tests). */
    fastingHours: testFieldsSchema.shape.fastingHours.nullable(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateDiagnosticTestInput = z.infer<typeof updateDiagnosticTestSchema>;

export const listDiagnosticTestsQuerySchema = paginationQuerySchema.extend({
  category: z.string().trim().min(1).max(60).optional(),
  branchId: objectIdSchema.optional(),
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
  /** Only tests that can (true) or cannot (false) be collected at home. */
  homeCollection: z.stringbool().optional(),
  /** Only tests that need fasting (true), or that don't (false). */
  fasting: z.stringbool().optional(),
  /** Missing: by category and name. `fastest`: the soonest report first. */
  sort: z.enum(['price_asc', 'price_desc', 'fastest']).optional(),
  /** test: single tests only. package: packages only. Missing: both. */
  kind: z.enum(['test', 'package']).optional(),
  /** Only those picked for the website's home page (true), or the others (false). */
  featured: z.stringbool().optional(),
  /** Only these tests (comma-separated ids), e.g. the ones on a prescription. */
  ids: z
    .string()
    .transform((v) => v.split(',').filter(Boolean))
    .pipe(z.array(objectIdSchema).max(50))
    .optional(),
});
export type ListDiagnosticTestsQuery = z.infer<typeof listDiagnosticTestsQuerySchema>;
