import { z } from 'zod';

import {
  emailAddress,
  optionalText,
  orEmpty,
  phoneNumber,
  requiredNumber,
  timeText as time,
  titleText,
} from '@/lib/schemas';

const block = z
  .object({ day: z.number().int().min(0).max(6), start: time, end: time })
  .refine((b) => b.start < b.end, { path: ['end'], message: 'End must be after start' });

type Block = z.infer<typeof block>;
const overlap = (a: Block, b: Block) => a.day === b.day && a.start < b.end && b.start < a.end;

/** Weekly hours: blocks on the same day must not overlap. */
const hours = z
  .array(block)
  .max(28, 'At most 28 blocks of hours')
  .superRefine((blocks, ctx) => {
    blocks.forEach((a, i) =>
      blocks.slice(i + 1).forEach((b, j) => {
        if (overlap(a, b))
          ctx.addIssue({
            code: 'custom',
            path: [i + j + 1, 'end'],
            message: 'Overlaps other hours on the same day',
          });
      }),
    );
  });

export const doctorFormSchema = z
  .object({
    name: titleText(2, 100).regex(/^[^\d]*$/, 'A name cannot contain numbers'),
    email: orEmpty(emailAddress).transform((v) => v || undefined),
    phone: orEmpty(phoneNumber).transform((v) => v || undefined),
    branchId: z.string().min(1, 'Choose a branch'),
    departmentId: z.string().min(1, 'Choose a department'),
    qualification: titleText(2, 150),
    specialization: optionalText(150),
    experienceYears: requiredNumber(0, 70),
    consultationFee: requiredNumber(0, 100000),
    slotMinutes: requiredNumber(5, 120),
    schedule: hours,
    bio: optionalText(1000),
    /** Takes online video consultations. */
    offersVideo: z.boolean(),
    /** Enabled for house calls: patients can book a home visit with this doctor. */
    offersHomeVisit: z.boolean().default(false),
    /** Weekly hours for home visits, apart from the OPD hours. */
    homeVisitSchedule: hours.default([]),
    /** The doctor's own home-visit fee ("" = the area's or the hospital's default, sent as null). */
    homeVisitFee: z
      .string()
      .trim()
      .regex(/^\d{0,7}$/, 'Whole rupees, or leave empty')
      .default('')
      .transform((v) => (v === '' ? null : Number(v))),
    /** The staff account the doctor signs in with ("" = none, sent as null to unlink). */
    userId: z.string().transform((v) => v || null),
  })
  .superRefine((d, ctx) => {
    d.homeVisitSchedule.forEach((h, i) => {
      if (d.schedule.some((c) => overlap(c, h)))
        ctx.addIssue({
          code: 'custom',
          path: ['homeVisitSchedule', i, 'end'],
          message: 'Overlaps the OPD hours: the doctor can’t be in both places',
        });
    });
  });

export type DoctorFormValues = z.input<typeof doctorFormSchema>;
export type DoctorFormOutput = z.output<typeof doctorFormSchema>;
