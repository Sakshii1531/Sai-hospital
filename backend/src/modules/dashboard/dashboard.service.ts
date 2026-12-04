import { Types } from 'mongoose';

import { hospitalDayRange, hospitalToday, hospitalWeekday } from '../../core/time/hospital-time.js';
import { appointmentService } from '../appointments/index.js';
import { doctorService } from '../doctors/index.js';
import { labOrderService } from '../lab-orders/index.js';
import { membershipService } from '../memberships/index.js';
import { paymentService } from '../payments/index.js';
import { userService } from '../users/index.js';
import type { AdminOverviewDto, OverviewQuery } from './dashboard.validators.js';

/** Read-only aggregation over other modules: owns no data of its own. */
export const dashboardService = {
  async overview({ branchId }: OverviewQuery): Promise<AdminOverviewDto> {
    const date = hospitalToday();
    const branch = branchId ? { branchId } : {};
    const weekEnd = new Date(hospitalDayRange(date).start.getTime() + 7 * 86_400_000);

    const [
      todayCounts,
      weekCounts,
      todayList,
      totalPatients,
      activeDoctors,
      working,
      queues,
      revenueToday,
      revenueMonth,
      openLabOrders,
      activeMemberships,
    ] = await Promise.all([
      appointmentService.statusCounts({ date, ...branchObjectId(branchId) }),
      appointmentService.statusCounts({
        startsAt: { $gte: new Date(), $lt: weekEnd },
        status: 'booked',
        ...branchObjectId(branchId),
      }),
      appointmentService.list({ page: 1, limit: 50, date, ...branch }),
      userService.countByRole('patient'),
      doctorService.countActive(branchId),
      doctorService.workingOn(hospitalWeekday(date), branchId),
      appointmentService.doctorQueues(date, branchId),
      paymentService.revenue({ branchId, from: date, to: date }),
      paymentService.revenue({ branchId, from: `${date.slice(0, 8)}01`, to: date }),
      labOrderService.countOpen(branchId),
      membershipService.countActive(),
    ]);

    const count = (status: keyof typeof todayCounts) => todayCounts[status] ?? 0;
    return {
      date,
      kpis: {
        appointmentsToday:
          Object.values(todayCounts).reduce((sum, n) => sum + (n ?? 0), 0) - count('cancelled'),
        waitingNow: count('booked') + count('checked_in'),
        completedToday: count('completed'),
        cancelledToday: count('cancelled'),
        upcomingWeek: weekCounts.booked ?? 0,
        totalPatients,
        activeDoctors,
        openLabOrders,
        activeMemberships,
        revenueMonth: revenueMonth.total,
      },
      revenueToday,
      todayAppointments: todayList.items,
      doctorsToday: working.map((d) => ({
        id: d.id,
        name: d.name,
        department: d.department.name,
        hours: d.schedule.map((w) => `${w.start}–${w.end}`).join(', '),
        waiting: queues.get(d.id)?.waiting ?? 0,
        completed: queues.get(d.id)?.completed ?? 0,
      })),
    };
  },
};

// Aggregation pipelines don't cast strings to ObjectIds, so convert explicitly.
const branchObjectId = (branchId?: string) => (branchId ? { branchId: new Types.ObjectId(branchId) } : {});
