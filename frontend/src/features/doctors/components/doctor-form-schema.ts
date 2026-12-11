import { z } from 'zod';

import { optionalText, requiredNumber } from '@/lib/schemas';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time');

const block = z
  .object({ day: z.number().int().min(0).max(6), start: time, end: time })
  .refine((b) => b.start < b.end, { path: ['end'], message: 'End must be after start' });

export const doctorFormSchema = z.object({
  name: z.string().trim().min(2, 'Required').max(100),
  email: z.union([z.literal(''), z.email('Invalid email')]).transform((v) => v || undefined),
  phone: optionalText(20),
  branchId: z.string().min(1, 'Choose a branch'),
  departmentId: z.string().min(1, 'Choose a department'),
  qualification: z.string().trim().min(2, 'Required').max(150),
  specialization: optionalText(150),
  experienceYears: requiredNumber(0, 70),
  consultationFee: requiredNumber(0, 100000),
  slotMinutes: requiredNumber(5, 120),
  schedule: z.array(block).superRefine((blocks, ctx) => {
    blocks.forEach((a, i) =>
      blocks.slice(i + 1).forEach((b, j) => {
        if (a.day === b.day && a.start < b.end && b.start < a.end)
          ctx.addIssue({
            code: 'custom',
            path: [i + j + 1, 'end'],
            message: 'Overlaps other hours on the same day',
          });
      }),
    );
  }),
  bio: optionalText(1000),
  /** Takes online video consultations. */
  offersVideo: z.boolean(),
  /** The staff account the doctor signs in with ("" = none, sent as null to unlink). */
  userId: z.string().transform((v) => v || null),
});

export type DoctorFormValues = z.input<typeof doctorFormSchema>;
export type DoctorFormOutput = z.output<typeof doctorFormSchema>;
