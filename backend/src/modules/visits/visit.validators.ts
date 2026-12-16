import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { nameRefSchema, objectIdSchema } from '../../core/http/schemas.js';
import { AppointmentSchema } from '../appointments/index.js';
import { PrescriptionSchema, savePrescriptionSchema } from '../teleconsult/index.js';

/** The same prescription as after a video consultation, without the consultation. */
export const VisitPrescriptionSchema = PrescriptionSchema.omit({ consultationId: true });
export type VisitPrescriptionDto = z.infer<typeof VisitPrescriptionSchema>;

/** One of the patient's prescriptions: from a hospital visit, or from a video consultation. */
export const PrescriptionListItemSchema = PrescriptionSchema.partial({ consultationId: true }).extend({
  mode: z.enum(['in_person', 'video', 'home_visit']),
});
export type PrescriptionListItem = z.infer<typeof PrescriptionListItemSchema>;

export const myPrescriptionsQuerySchema = paginationQuerySchema;
export type MyPrescriptionsQuery = z.infer<typeof myPrescriptionsQuerySchema>;

export const VisitSchema = z.object({
  appointment: AppointmentSchema,
  prescription: VisitPrescriptionSchema.nullable(),
  /** The visit's doctor only: whether they may write or change the prescription and notes now. */
  canEdit: z.boolean(),
  /** The visit's doctor only. */
  doctorNotes: z.string().optional(),
});
export type VisitDto = z.infer<typeof VisitSchema>;

/** What the visit's doctor can look back on: the same person's earlier visits and lab reports. */
export const VisitHistorySchema = z.object({
  patient: z.object({
    name: z.string(),
    age: z.number().int().optional(),
    gender: z.string().optional(),
    bloodGroup: z.string().optional(),
  }),
  visits: z.array(
    z.object({
      id: z.string(),
      mode: z.enum(['in_person', 'video', 'home_visit']),
      date: z.string(),
      doctor: nameRefSchema,
      department: nameRefSchema,
      /** What the patient wrote when booking. */
      reason: z.string().optional(),
      prescription: PrescriptionSchema.pick({
        diagnosis: true,
        complaints: true,
        medicines: true,
        tests: true,
        advice: true,
        followUpDate: true,
      }).nullable(),
      /** Only notes this doctor wrote themselves. */
      doctorNotes: z.string().optional(),
    }),
  ),
  reports: z.array(
    z.object({
      orderId: z.string(),
      date: z.string(),
      tests: z.array(z.string()),
      files: z.array(z.object({ id: z.string(), fileName: z.string() })),
    }),
  ),
});
export type VisitHistoryDto = z.infer<typeof VisitHistorySchema>;
export const historyReportParamsSchema = z.object({
  id: objectIdSchema,
  orderId: objectIdSchema,
  reportId: objectIdSchema,
});

const notesSchema = z.string().trim().max(4000);

/** The doctor ends the visit, with or without a prescription and private notes. */
export const finishVisitSchema = z.object({
  notes: notesSchema.optional(),
  prescription: savePrescriptionSchema.optional(),
});
export type FinishVisitInput = z.infer<typeof finishVisitSchema>;

/** Afterwards: write or amend either. `notes` of "" clears them. */
export const updateVisitSchema = finishVisitSchema.refine(
  (v) => Object.keys(v).length > 0,
  'Nothing to update',
);
export type UpdateVisitInput = z.infer<typeof updateVisitSchema>;

export const visitFeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});
export type VisitFeedbackInput = z.infer<typeof visitFeedbackSchema>;
