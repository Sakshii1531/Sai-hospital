import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  birthDateSchema,
  dateOnlySchema,
  nameRefSchema,
  objectIdSchema,
  personNameSchema,
  phoneSchema,
  searchQuerySchema,
  timeSchema,
} from '../../core/http/schemas.js';
import { ageSchema, bookingSessionSchema } from '../intake/index.js';
import { LEAD_SERVICES, LEAD_STEPS } from './lead.model.js';

/**
 * What the booking form saves as the visitor goes: everything chosen so far, every time. Only the
 * name and phone are needed; the rest may still be half filled in.
 */
export const saveLeadSchema = z.object({
  sessionId: bookingSessionSchema,
  name: personNameSchema,
  phone: phoneSchema,
  fatherName: z.string().trim().min(1).max(100).optional(),
  age: ageSchema.optional(),
  dateOfBirth: birthDateSchema.optional(),
  address: z.string().trim().min(1).max(300).optional(),
  illness: z.string().trim().min(1).max(500).optional(),
  serviceType: z.enum(LEAD_SERVICES).optional(),
  doctorId: objectIdSchema.optional(),
  departmentId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
  testIds: z.array(objectIdSchema).max(30).optional(),
  pincode: z
    .string()
    .regex(/^[1-9]\d{5}$/)
    .optional(),
  date: dateOnlySchema.optional(),
  time: timeSchema.optional(),
  step: z.enum(LEAD_STEPS),
});
export type SaveLeadInput = z.infer<typeof saveLeadSchema>;

/** Nothing about the person comes back: anyone can send a phone number here. */
export const LeadSavedSchema = z.object({ saved: z.boolean() });

/**
 * in_progress: active in the last half hour · abandoned: stopped before paying · payment_pending:
 * the time is held while they pay · payment_failed: the payment was refused · slot_lost: paid after
 * the time had gone, money returned · converted: booking confirmed · closed: by staff.
 */
export const LEAD_STATUSES = [
  'in_progress',
  'abandoned',
  'payment_pending',
  'payment_failed',
  'slot_lost',
  'converted',
  'closed',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LeadSchema = z.object({
  id: z.string(),
  status: z.enum(LEAD_STATUSES),
  step: z.enum(LEAD_STEPS),
  name: z.string(),
  phone: z.string(),
  fatherName: z.string().optional(),
  age: z.number().int().optional(),
  dateOfBirth: z.string().optional(),
  address: z.string().optional(),
  illness: z.string().optional(),
  serviceType: z.enum(LEAD_SERVICES).optional(),
  doctor: nameRefSchema.optional(),
  department: nameRefSchema.optional(),
  branch: nameRefSchema.optional(),
  tests: z.array(nameRefSchema),
  pincode: z.string().optional(),
  date: z.string().optional(),
  time: z.string().optional(),
  /** Whether they have an account (signed in while booking). */
  hasAccount: z.boolean(),
  /** The amount of the booking waiting for (or confirmed by) payment. */
  amount: z.number().int().optional(),
  attempts: z.number().int(),
  contactedAt: z.string().optional(),
  note: z.string().optional(),
  lastActivityAt: z.string(),
  convertedAt: z.string().optional(),
  createdAt: z.string(),
});
export type LeadDto = z.infer<typeof LeadSchema>;

export const listLeadsQuerySchema = paginationQuerySchema.extend({
  /** "open": every one not converted or closed. */
  status: z.enum([...LEAD_STATUSES, 'open']).optional(),
  serviceType: z.enum(LEAD_SERVICES).optional(),
  /** Name or phone. */
  search: searchQuerySchema,
});
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export const updateLeadSchema = z
  .object({
    contacted: z.boolean(),
    closed: z.boolean(),
    /** "" clears it. */
    note: z.string().trim().max(500),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
