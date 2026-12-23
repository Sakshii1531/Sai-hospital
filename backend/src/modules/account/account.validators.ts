import { z } from 'zod';

/** What deleting the account would do, shown before the patient confirms. */
export const DeletionCheckSchema = z.object({
  /** False while something below blocks deletion. */
  canDelete: z.boolean(),
  /** Why the account can't be deleted yet, e.g. paid visits still to come. */
  blockers: z.array(z.string()),
  /** Unpaid visits and lab orders that deleting will cancel. */
  willCancel: z.object({
    appointments: z.number().int(),
    labOrders: z.number().int(),
    homeCollections: z.number().int(),
  }),
  /** An active membership's remaining benefits are lost (no refund). */
  hasActiveMembership: z.boolean(),
  familyMembers: z.number().int(),
});
export type DeletionCheckDto = z.infer<typeof DeletionCheckSchema>;

export const deleteAccountSchema = z.object({
  /** The code texted by POST /account/delete/code, to confirm it's really the patient. */
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code'),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
