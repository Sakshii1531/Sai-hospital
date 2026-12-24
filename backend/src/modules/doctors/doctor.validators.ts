import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import {
  amountSchema,
  dateOnlySchema,
  emailSchema,
  isActiveQuerySchema,
  nameRefSchema,
  objectIdSchema,
  phoneSchema,
  searchQuerySchema,
  timeSchema,
  titleSchema,
} from '../../core/http/schemas.js';
import { toMinutes } from '../../core/time/hospital-time.js';

export const scheduleWindowSchema = z
  .object({
    day: z.number().int().min(0).max(6),
    start: timeSchema,
    end: timeSchema,
  })
  .refine((w) => toMinutes(w.start) < toMinutes(w.end), {
    message: 'End must be after start',
    path: ['end'],
  });

type Window = { day: number; start: string; end: string };
const apart = (a: Window, b: Window) =>
  a.day !== b.day || toMinutes(a.end) <= toMinutes(b.start) || toMinutes(b.end) <= toMinutes(a.start);

const scheduleSchema = z
  .array(scheduleWindowSchema)
  .max(28)
  .refine(
    (windows) => windows.every((a, i) => windows.every((b, j) => i === j || apart(a, b))),
    'Schedule windows on the same day must not overlap',
  );

/** Whether home-visit hours stay clear of the clinic hours (the doctor can't be in both places). */
export const homeHoursProblem = (clinic: Window[], home: Window[]) =>
  home.some((h) => clinic.some((c) => !apart(h, c)))
    ? 'Home-visit hours must not overlap the clinic (OPD) hours on the same day'
    : undefined;

export const DoctorSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().optional(),
  phone: z.string().optional(),
  branch: nameRefSchema,
  department: nameRefSchema,
  qualification: z.string(),
  specialization: z.string().optional(),
  experienceYears: z.number().int(),
  consultationFee: z.number().int(),
  slotMinutes: z.number().int(),
  schedule: z.array(z.object({ day: z.number().int(), start: z.string(), end: z.string() })),
  bio: z.string().optional(),
  /** Absolute URL, or a path relative to the API base URL (e.g. "/media/doctors/x.jpg"). */
  photoUrl: z.string().optional(),
  /** Takes online video consultations. */
  offersVideo: z.boolean(),
  /** Enabled for house calls by the admin. */
  offersHomeVisit: z.boolean(),
  /** Weekly hours for home visits, apart from the clinic hours. */
  homeVisitSchedule: z.array(z.object({ day: z.number().int(), start: z.string(), end: z.string() })),
  /** The doctor's own home-visit fee; absent: the area's or the hospital's default applies. */
  homeVisitFee: z.number().int().optional(),
  /** Staff only: the admin-panel account the doctor signs in with (for video consultations). */
  userId: z.string().optional(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type DoctorDto = z.infer<typeof DoctorSchema>;

// No .default() here: Zod applies defaults even inside .partial(), so a PATCH of
// { isActive } would also reset unspecified fields. Defaults go on the create schema only.
const doctorFields = z.object({
  name: titleSchema(2, 100).regex(/^[^\d]*$/, 'A name cannot contain numbers'),
  /** "" clears an optional field when updating. */
  email: emailSchema.or(z.literal('')).optional(),
  phone: phoneSchema.or(z.literal('')).optional(),
  branchId: objectIdSchema,
  departmentId: objectIdSchema,
  qualification: titleSchema(2, 150),
  specialization: z.string().trim().max(150).optional(),
  experienceYears: z.number().int().min(0).max(70),
  consultationFee: amountSchema.max(100_000),
  slotMinutes: z.number().int().min(5).max(120),
  schedule: scheduleSchema,
  bio: z.string().trim().max(1000).optional(),
  offersVideo: z.boolean(),
  offersHomeVisit: z.boolean(),
  homeVisitSchedule: scheduleSchema,
  /** null: no fee of the doctor's own (the area's or the default applies). */
  homeVisitFee: amountSchema.nullable(),
  /** Links a staff account (null unlinks). */
  userId: objectIdSchema.nullable(),
});
export const createDoctorSchema = doctorFields
  .extend({
    slotMinutes: doctorFields.shape.slotMinutes.default(15),
    schedule: doctorFields.shape.schedule.default([]),
    offersVideo: doctorFields.shape.offersVideo.default(false),
    offersHomeVisit: doctorFields.shape.offersHomeVisit.default(false),
    homeVisitSchedule: doctorFields.shape.homeVisitSchedule.default([]),
    homeVisitFee: doctorFields.shape.homeVisitFee.optional(),
    userId: doctorFields.shape.userId.optional(),
  })
  .superRefine((d, ctx) => {
    const problem = homeHoursProblem(d.schedule, d.homeVisitSchedule);
    if (problem) ctx.addIssue({ code: 'custom', path: ['homeVisitSchedule'], message: problem });
  });
export type CreateDoctorInput = z.infer<typeof createDoctorSchema>;

export const updateDoctorSchema = doctorFields
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateDoctorInput = z.infer<typeof updateDoctorSchema>;

export const listDoctorsQuerySchema = paginationQuerySchema.extend({
  branchId: objectIdSchema.optional(),
  departmentId: objectIdSchema.optional(),
  /** Several specialities at once, comma-separated ("id1,id2"): doctors in any of them. */
  departmentIds: z
    .string()
    .trim()
    .transform((v) => [
      ...new Set(
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(objectIdSchema).max(30))
    .optional(),
  search: searchQuerySchema,
  isActive: isActiveQuerySchema,
  /** Only doctors who take online video consultations. */
  offersVideo: z.stringbool().optional(),
  /** Only doctors enabled for home visits. */
  offersHomeVisit: z.stringbool().optional(),
  /** Only doctors who consult on this day of the week (from their weekly schedule), e.g. today's date. */
  availableOn: dateOnlySchema.optional(),
});
export type ListDoctorsQuery = z.infer<typeof listDoctorsQuerySchema>;
