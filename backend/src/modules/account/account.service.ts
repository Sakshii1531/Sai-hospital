import { randomBytes } from 'node:crypto';

import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { appointmentService } from '../appointments/index.js';
import { authService, hashPassword, verifyPassword } from '../auth/index.js';
import { familyService } from '../family/index.js';
import { labOrderService } from '../lab-orders/index.js';
import { membershipService } from '../memberships/index.js';
import { newsletterService } from '../newsletter/index.js';
import { userService } from '../users/index.js';
import type { DeleteAccountInput, DeletionCheckDto } from './account.validators.js';

const CANCEL_REASON = 'Account deleted by the patient';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * What stands in the way of deleting a patient's account, and what deleting would cancel.
 * Paid visits still to come, and lab work already started or paid, need the hospital (refund or
 * the visit itself) first. Unpaid visits and unstarted unpaid lab orders are simply cancelled.
 */
async function plan(patientId: string) {
  const [visits, orders, membership, family] = await Promise.all([
    appointmentService.openForPatient(patientId),
    labOrderService.openForPatient(patientId),
    membershipService.activeFor(patientId),
    familyService.listMine(patientId),
  ]);
  const paidVisits = visits.filter((v) => v.paymentStatus === 'paid');
  const cancelVisits = visits.filter((v) => v.paymentStatus !== 'paid');
  const busyOrders = orders.filter((o) => o.status !== 'ordered' || o.paymentStatus === 'paid');
  const cancelOrders = orders.filter((o) => o.status === 'ordered' && o.paymentStatus !== 'paid');

  const blockers: string[] = [];
  if (paidVisits.length)
    blockers.push(
      `You have ${plural(paidVisits.length, 'paid visit', 'paid visits')} still to come. Attend ${paidVisits.length === 1 ? 'it' : 'them'}, or contact the hospital to cancel and refund ${paidVisits.length === 1 ? 'it' : 'them'} first.`,
    );
  if (busyOrders.length)
    blockers.push(
      `You have ${plural(busyOrders.length, 'lab order', 'lab orders')} in progress or paid. Wait for the reports, or contact the hospital to cancel ${busyOrders.length === 1 ? 'it' : 'them'} first.`,
    );

  return {
    check: {
      canDelete: blockers.length === 0,
      blockers,
      willCancel: { appointments: cancelVisits.length, labOrders: cancelOrders.length },
      hasActiveMembership: Boolean(membership),
      familyMembers: family.length,
    } satisfies DeletionCheckDto,
    cancelVisits,
    cancelOrders,
  };
}

export const accountService = {
  async deletionCheck(patientId: string): Promise<DeletionCheckDto> {
    return (await plan(patientId)).check;
  },

  /**
   * Deletes a patient's account at their request (after the password check):
   * cancels unpaid visits and lab orders still to come, removes family members and the
   * newsletter subscription, erases personal details and signs out every device.
   * Visit, lab and payment records are kept, anonymised, as hospitals must keep them.
   */
  async deleteAccount(patientId: string, { password }: DeleteAccountInput) {
    const credentials = await userService.findCredentialsById(patientId);
    if (!credentials?.isActive) throw AppError.unauthorized('Session expired, please log in again');
    if (!(await verifyPassword(password, credentials.passwordHash))) {
      throw AppError.badRequest('Your password is not correct', [
        { path: 'password', message: 'Your password is not correct' },
      ]);
    }

    const { check, cancelVisits, cancelOrders } = await plan(patientId);
    if (!check.canDelete) throw AppError.badRequest(check.blockers.join(' '));

    for (const v of cancelVisits)
      await appointmentService.applyStatus(v._id.toString(), 'cancelled', CANCEL_REASON);
    for (const o of cancelOrders)
      await labOrderService.applyStatus(o._id.toString(), 'cancelled', CANCEL_REASON);
    await familyService.removeAllFor(patientId);

    const { email } = await userService.anonymize(
      patientId,
      await hashPassword(randomBytes(32).toString('base64url')),
    );
    await newsletterService.removeEmail(email);
    await authService.logoutAll(patientId);
    logger.info(
      { userId: patientId, cancelled: check.willCancel },
      'Patient deleted their account; personal details erased',
    );
  },
};
