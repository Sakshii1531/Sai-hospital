import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  amountSchema,
  isActiveQuerySchema,
  nameRefSchema,
  objectIdSchema,
  searchQuerySchema,
} from '../../core/http/schemas.js';

export const DiagnosticTestSchema = z.object({
  id: z.string(),
  name: z.string(),
  code: z.string(),
  category: z.string(),
  description: z.string().optional(),
  sampleType: z.string().optional(),
  preparation: z.string().optional(),
  turnaroundHours: z.number().int(),
  price: z.number().int(),
  branches: z.array(nameRefSchema),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DiagnosticTestDto = z.infer<typeof DiagnosticTestSchema>;

export const createDiagnosticTestSchema = z.object({
  name: z.string().trim().min(2).max(150),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/, '2–20 letters, digits or dashes'),
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().max(1000).optional(),
  sampleType: z.string().trim().max(60).optional(),
  preparation: z.string().trim().max(500).optional(),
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
});
export type ListDiagnosticTestsQuery = z.infer<typeof listDiagnosticTestsQuerySchema>;
