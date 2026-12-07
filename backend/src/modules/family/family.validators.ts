import { z } from 'zod';

import { dateOnlySchema, phoneSchema } from '../../core/http/schemas.js';
import { GENDERS, RELATIONS } from './family.model.js';

/** Most family members one account can hold. */
export const MAX_FAMILY_MEMBERS = 10;

export const FamilyMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  relation: z.enum(RELATIONS),
  dateOfBirth: z.string().optional(),
  gender: z.enum(GENDERS).optional(),
  phone: z.string().optional(),
  createdAt: z.string(),
});
export type FamilyMemberDto = z.infer<typeof FamilyMemberSchema>;

/** On a visit or order: who it's for, when not the account holder. */
export const ForMemberSchema = z.object({ id: z.string(), name: z.string(), relation: z.enum(RELATIONS) });
export type ForMemberDto = z.infer<typeof ForMemberSchema>;

const notInFuture = (v: string) => v <= new Date().toISOString().slice(0, 10);

const fields = {
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100)
    .regex(/^\p{L}[\p{L}\p{M} .'-]*$/u, "Use letters and spaces only (. ' - allowed)"),
  relation: z.enum(RELATIONS),
  dateOfBirth: dateOnlySchema
    .refine(notInFuture, 'Date of birth cannot be in the future')
    .refine((v) => v >= '1900-01-01', 'Enter a real date of birth'),
  gender: z.enum(GENDERS),
  phone: phoneSchema,
};

export const createFamilyMemberSchema = z.object({
  name: fields.name,
  relation: fields.relation,
  dateOfBirth: fields.dateOfBirth.optional(),
  gender: fields.gender.optional(),
  phone: fields.phone.optional(),
});
export type CreateFamilyMemberInput = z.infer<typeof createFamilyMemberSchema>;

/** "" clears an optional field. */
export const updateFamilyMemberSchema = z
  .object({
    name: fields.name.optional(),
    relation: fields.relation.optional(),
    dateOfBirth: fields.dateOfBirth.or(z.literal('')).optional(),
    gender: fields.gender.or(z.literal('')).optional(),
    phone: fields.phone.or(z.literal('')).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateFamilyMemberInput = z.infer<typeof updateFamilyMemberSchema>;
