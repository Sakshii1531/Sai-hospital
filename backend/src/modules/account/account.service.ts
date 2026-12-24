import { randomBytes } from 'node:crypto';

import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { appointmentService } from '../appointments/index.js';
import { authService, hashPassword, otpService } from '../auth/index.js';
import { familyService } from '../family/index.js';
import { homeCollectionService, patientAddressService } from '../home-collection/index.js';
import { inboxService, pushService } from '../inbox/index.js';
import { labOrderService } from '../lab-orders/index.js';
import { leadService } from '../leads/index.js';
import { membershipService } from '../memberships/index.js';
import { newsletterService } from '../newsletter/index.js';
import { patientReviewService } from '../reviews/index.js';
import { supportService } from '../support/index.js';
import { teleconsultService } from '../teleconsult/index.js';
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
  const [visits, orders, collections, membership, family] = await Promise.all([
    appointmentService.openForPatient(patientId),
    labOrderService.openForPatient(patientId),
    homeCollectionService.openForPatient(patientId),
    membershipService.activeFor(patientId),
    familyService.listMine(patientId),
  ]);
  const paidVisits = visits.filter((v) => v.paymentStatus === 'paid');
  const cancelVisits = visits.filter((v) => v.paymentStatus !== 'paid');
  // Not started and not paid (incl. app orders still waiting for their payment): simply cancelled.
  const untouched = (o: (typeof orders)[number]) =>
    (o.status === 'ordered' || o.status === 'pending_payment') && o.paymentStatus !== 'paid';
  const busyOrders = orders.filter((o) => !untouched(o));
  const cancelOrders = orders.filter(untouched);
  // Home collections not yet underway and not paid can simply be called off.
  const notStarted = ['pending_payment', 'confirmed', 'approved', 'assigned', 'reschedule_required'];
  const cancelCollections = collections.filter((c) => notStarted.includes(c.status) && c.paidAmount === 0);
  const busyCollections = collections.filter((c) => !cancelCollections.includes(c));

  const blockers: string[] = [];
  if (paidVisits.length)
    blockers.push(
      `You have ${plural(paidVisits.length, 'paid visit', 'paid visits')} still to come. Attend ${paidVisits.length === 1 ? 'it' : 'them'}, or contact the hospital to cancel and refund ${paidVisits.length === 1 ? 'it' : 'them'} first.`,
    );
  if (busyOrders.length)
    blockers.push(
      `You have ${plural(busyOrders.length, 'lab order', 'lab orders')} in progress or paid. Wait for the reports, or contact the hospital to cancel ${busyOrders.length === 1 ? 'it' : 'them'} first.`,
    );

  if (busyCollections.length)
    blockers.push(
      `You have ${plural(busyCollections.length, 'home collection', 'home collections')} in progress or paid. Wait for the reports, or cancel ${busyCollections.length === 1 ? 'it' : 'them'} first.`,
    );

  return {
    check: {
      canDelete: blockers.length === 0,
      blockers,
      willCancel: {
        appointments: cancelVisits.length,
        labOrders: cancelOrders.length,
        homeCollections: cancelCollections.length,
      },
      hasActiveMembership: Boolean(membership),
      familyMembers: family.length,
    } satisfies DeletionCheckDto,
    cancelVisits,
    cancelOrders,
    cancelCollections,
  };
}

export const accountService = {
  async deletionCheck(patientId: string): Promise<DeletionCheckDto> {
    return (await plan(patientId)).check;
  },

  /** Texts the patient a code to confirm deleting their account. */
  async sendDeletionCode(patientId: string) {
    const user = await userService.getById(patientId);
    if (!user.mobile) {
      throw AppError.badRequest('Sign out, then sign in again with your mobile number to confirm this.');
    }
    return otpService.send(user.mobile, 'delete_account');
  },

  /**
   * Deletes a patient's account at their request (after checking the code texted to them):
   * cancels unpaid visits and lab orders still to come, removes family members and the
   * newsletter subscription, support chats and messages, erases personal details and signs out every device.
   * Visit, lab and payment records are kept, anonymised, as hospitals must keep them.
   */
  async deleteAccount(patientId: string, { code }: DeleteAccountInput) {
    const user = await userService.getById(patientId);
    if (!user.isActive) throw AppError.unauthorized('Session expired, please log in again');
    if (!user.mobile) {
      throw AppError.badRequest('Sign out, then sign in again with your mobile number to confirm this.');
    }

    const { check, cancelVisits, cancelOrders, cancelCollections } = await plan(patientId);
    if (!check.canDelete) throw AppError.badRequest(check.blockers.join(' '));
    // Checked last, so a blocked deletion doesn't use up the code.
    await otpService.verify(user.mobile, 'delete_account', code);

    for (const v of cancelVisits) {
      await appointmentService.applyStatus(v._id.toString(), 'cancelled', CANCEL_REASON, undefined, 'none');
      if (v.mode === 'video')
        await teleconsultService.closeForDeletedAccount(v._id.toString(), CANCEL_REASON);
    }
    for (const o of cancelOrders)
      await labOrderService.applyStatus(o._id.toString(), 'cancelled', CANCEL_REASON);
    for (const c of cancelCollections)
      await homeCollectionService.cancelForDeletedAccount(c, {
        id: patientId,
        role: 'patient',
        permissions: [],
      });
    await familyService.removeAllFor(patientId);
    // Their reviews carry their name.
    await patientReviewService.removeAllFor(patientId);
    await patientAddressService.removeAllFor(patientId);
    // What they typed on the booking form, finished or not.
    await leadService.removeAllFor(patientId, user.mobile);
    await appointmentService.forgetIntake(patientId);
    await labOrderService.forgetIntake(patientId);
    await homeCollectionService.forgetIntake(patientId);

    // Support chats and messages hold their name, phone and what they were told.
    await supportService.removeAllFor(patientId);
    await inboxService.removeAllFor(patientId);

    await pushService.forgetUser(patientId);
    const { email } = await userService.anonymize(
      patientId,
      await hashPassword(randomBytes(32).toString('base64url')),
    );
    if (email) await newsletterService.removeEmail(email);
    await authService.logoutAll(patientId);
    logger.info(
      { userId: patientId, cancelled: check.willCancel },
      'Patient deleted their account; personal details erased',
    );
  },
};
