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
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DiagnosticTestDto = z.infer<typeof DiagnosticTestSchema>;

export const createDiagnosticTestSchema = z.object({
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
  turnaroundHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 30),
  price: amountSchema,
  branchIds: z.array(objectIdSchema).min(1, 'Select at least one branch'),
});
export type CreateDiagnosticTestInput = z.infer<typeof createDiagnosticTestSchema>;

export const updateDiagnosticTestSchema = createDiagnosticTestSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateDiagnosticTestInput = z.infer<typeof updateDiagnosticTestSchema>;

export const listDiagnosticTestsQuerySchema = paginationQuerySchema.extend({
  category: z.string().trim().min(1).max(60).optional(),
  branchId: objectIdSchema.optional(),
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
  /** Only tests that can (true) or cannot (false) be collected at home. */
  homeCollection: z.stringbool().optional(),
  /** Only these tests (comma-separated ids), e.g. the ones on a prescription. */
  ids: z
    .string()
    .transform((v) => v.split(',').filter(Boolean))
    .pipe(z.array(objectIdSchema).max(50))
    .optional(),
});
export type ListDiagnosticTestsQuery = z.infer<typeof listDiagnosticTestsQuerySchema>;
