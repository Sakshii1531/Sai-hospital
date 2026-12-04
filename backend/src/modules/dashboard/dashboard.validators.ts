import { z } from 'zod';

import { objectIdSchema } from '../../core/http/schemas.js';
import { AppointmentSchema } from '../appointments/index.js';
import { RevenueSchema } from '../payments/index.js';

export const overviewQuerySchema = z.object({ branchId: objectIdSchema.optional() });
export type OverviewQuery = z.infer<typeof overviewQuerySchema>;

export const AdminOverviewSchema = z.object({
  date: z.string(),
  kpis: z.object({
    appointmentsToday: z.number().int(),
    waitingNow: z.number().int(),
    completedToday: z.number().int(),
    cancelledToday: z.number().int(),
    upcomingWeek: z.number().int(),
    totalPatients: z.number().int(),
    activeDoctors: z.number().int(),
    openLabOrders: z.number().int(),
    activeMemberships: z.number().int(),
    revenueMonth: z.number().int(),
  }),
  /** Money received today, by method and purpose. */
  revenueToday: RevenueSchema,
  todayAppointments: z.array(AppointmentSchema),
  doctorsToday: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      department: z.string(),
      hours: z.string(),
      waiting: z.number().int(),
      completed: z.number().int(),
    }),
  ),
});
export type AdminOverviewDto = z.infer<typeof AdminOverviewSchema>;
