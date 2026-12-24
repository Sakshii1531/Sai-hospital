import { randomBytes } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { logger } from '../../core/logger.js';
import { hospitalToday } from '../../core/time/hospital-time.js';
import { paymentService, registerRefundSource } from '../payments/index.js';
import { activityService } from './activity.service.js';
import { HomeCollectionBookingModel, type HomeCollectionBooking } from './booking.model.js';
import type { ListRefundsQuery, RefundDto } from './home-collection.validators.js';
import { notifyPatient } from './notify.js';
import { RefundModel, type Refund } from './refund.model.js';

const newRefundNo = () =>
  `RFD-${hospitalToday().slice(2).replaceAll('-', '')}-${randomBytes(3).toString('hex').toUpperCase()}`;

type Populated = { _id: Types.ObjectId; bookingNo?: string; name?: string };

function toRefundDto(r: Refund): RefundDto {
  const booking = r.bookingId as unknown as Populated;
  const patient = r.patientId as unknown as Populated;
  return {
    id: r._id.toString(),
    refundNo: r.refundNo,
    bookingId: booking._id ? booking._id.toString() : String(r.bookingId),
    bookingNo: booking.bookingNo ?? '',
    patient: { id: patient._id ? patient._id.toString() : String(r.patientId), name: patient.name ?? '' },
    amount: r.amount,
    reason: r.reason,
    status: r.status,
    provider: r.provider,
    ...(r.gatewayRefundId && { gatewayRefundId: r.gatewayRefundId }),
    ...(r.reference && { reference: r.reference }),
    ...(r.failureReason && { failureReason: r.failureReason }),
    attempts: r.attempts,
    ...(r.processedAt && { processedAt: r.processedAt.toISOString() }),
    createdAt: r.createdAt.toISOString(),
  };
}

const populate = [
  { path: 'bookingId', select: 'bookingNo' },
  { path: 'patientId', select: 'name' },
];

async function getDto(id: Types.ObjectId | string) {
  const r = await RefundModel.findById(id).populate(populate).lean<Refund>().exec();
  if (!r) throw AppError.notFound('Refund not found');
  return toRefundDto(r);
}

/**
 * The booking's payment status follows its refunds: any still owed → refund_pending; all of the
 * money back → refunded; some → partially_refunded.
 */
async function syncPaymentStatus(bookingId: Types.ObjectId) {
  const [booking, refunds] = await Promise.all([
    HomeCollectionBookingModel.findById(bookingId).lean<HomeCollectionBooking>().exec(),
    RefundModel.find({ bookingId }).lean<Refund[]>().exec(),
  ]);
  if (!booking || booking.paidAmount === 0) return;
  const processed = refunds.filter((r) => r.status === 'processed').reduce((sum, r) => sum + r.amount, 0);
  const owed = refunds.some((r) => r.status !== 'processed');
  const paymentStatus = owed
    ? 'refund_pending'
    : processed >= booking.paidAmount
      ? 'refunded'
      : processed > 0
        ? 'partially_refunded'
        : 'paid';
  await HomeCollectionBookingModel.updateOne({ _id: bookingId }, { paymentStatus }).exec();
}

registerRefundSource(async ({ from, to, branchId }) => {
  const [row] = await RefundModel.aggregate<{ total: number }>([
    { $match: { status: 'processed', processedAt: { $gte: from, $lt: to } } },
    ...(branchId
      ? [
          {
            $lookup: {
              from: HomeCollectionBookingModel.collection.name,
              localField: 'bookingId',
              foreignField: '_id',
              as: 'booking',
            },
          },
          { $match: { 'booking.branchId': new Types.ObjectId(branchId) } },
        ]
      : []),
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]).exec();
  return row?.total ?? 0;
});

export const refundService = {
  /**
   * Starts a refund. The booking's refunded total is raised in the same atomic step that checks
   * it stays within what was paid, so a double click or two admins can't refund twice.
   * Returns null when there is nothing to refund.
   */
  async request(bookingId: Types.ObjectId | string, amount: number, reason: string, actor?: AuthUser) {
    if (amount <= 0) return null;
    const booking = await HomeCollectionBookingModel.findOneAndUpdate(
      { _id: bookingId, $expr: { $gte: ['$paidAmount', { $add: ['$refundedAmount', amount] }] } },
      { $inc: { refundedAmount: amount }, $set: { paymentStatus: 'refund_pending' } },
      { returnDocument: 'after' },
    )
      .lean<HomeCollectionBooking>()
      .exec();
    if (!booking) throw AppError.badRequest('That is more than was paid and not yet refunded');
    const payment = await paymentService.findPaid('home_collection', booking._id.toString());
    const refund = await RefundModel.create({
      refundNo: newRefundNo(),
      bookingId: booking._id,
      patientId: booking.patientId,
      ...(payment && { paymentId: payment.id }),
      amount,
      reason,
      status: 'pending',
      provider: 'manual',
      ...(actor && { requestedBy: actor.id }),
    });
    await activityService.log({
      bookingId: booking._id,
      action: 'refund_requested',
      ...(actor && { actor }),
      note: `₹${amount}: ${reason}`,
      visibleToPatient: true,
    });
    await this.process(refund._id);
    return getDto(refund._id);
  },

  /**
   * Sends the money back through the gateway the patient paid with. Cash taken at the door can
   * only be handed back by staff: those stay pending until marked done. A gateway error is
   * recorded on the refund (failed) for staff to retry; the booking keeps showing it as owed.
   */
  async process(id: Types.ObjectId | string, actor?: AuthUser) {
    const refund = await RefundModel.findById(id).lean<Refund>().exec();
    if (!refund || refund.status === 'processed') return;
    if (!refund.paymentId) {
      await RefundModel.updateOne({ _id: id }, { $inc: { attempts: 1 }, provider: 'manual' }).exec();
      return;
    }
    try {
      const result = await paymentService.refund(refund.paymentId.toString(), refund.amount, {
        refundNo: refund.refundNo,
      });
      if (result.provider === 'manual') {
        await RefundModel.updateOne({ _id: id }, { $inc: { attempts: 1 }, provider: 'manual' }).exec();
        return;
      }
      await RefundModel.updateOne(
        { _id: id, status: { $ne: 'processed' } },
        {
          $set: {
            status: 'processed',
            provider: result.provider,
            ...(result.refundId && { gatewayRefundId: result.refundId }),
            processedAt: new Date(),
            ...(actor && { processedBy: actor.id }),
          },
          $unset: { failureReason: 1 },
          $inc: { attempts: 1 },
        },
      ).exec();
      await this.afterProcessed(refund, actor);
    } catch (err) {
      logger.warn({ err, refundId: String(id) }, 'Refund failed');
      await RefundModel.updateOne(
        { _id: id },
        {
          $set: {
            status: 'failed',
            failureReason: err instanceof Error ? err.message.slice(0, 200) : 'Failed',
          },
          $inc: { attempts: 1 },
        },
      ).exec();
      await activityService.log({
        bookingId: refund.bookingId,
        action: 'refund_failed',
        ...(actor && { actor }),
        note: `₹${refund.amount} could not be refunded automatically; staff will retry`,
      });
      await syncPaymentStatus(refund.bookingId);
    }
  },

  async afterProcessed(refund: Refund, actor?: AuthUser) {
    await syncPaymentStatus(refund.bookingId);
    await activityService.log({
      bookingId: refund.bookingId,
      action: 'refund_processed',
      ...(actor && { actor }),
      note: `₹${refund.amount} refunded`,
      visibleToPatient: true,
    });
    const booking = await HomeCollectionBookingModel.findById(refund.bookingId)
      .lean<HomeCollectionBooking>()
      .exec();
    if (booking) await notifyPatient(booking, 'refund_processed', { amount: String(refund.amount) });
  },

  /** Admin: try a failed gateway refund again. */
  async retry(id: string, actor: AuthUser) {
    const refund = await RefundModel.findById(id).lean<Refund>().exec();
    if (!refund) throw AppError.notFound('Refund not found');
    if (refund.status !== 'failed') throw AppError.badRequest('Only failed refunds can be retried');
    await RefundModel.updateOne({ _id: id, status: 'failed' }, { status: 'pending' }).exec();
    await this.process(refund._id, actor);
    return getDto(id);
  },

  /** Admin: money handed back by hand (cash, bank transfer) or settled in the gateway's dashboard. */
  async markProcessed(id: string, reference: string, actor: AuthUser) {
    const updated = await RefundModel.findOneAndUpdate(
      { _id: id, status: { $in: ['pending', 'failed'] } },
      {
        $set: { status: 'processed', reference, processedAt: new Date(), processedBy: actor.id },
        $unset: { failureReason: 1 },
      },
      { returnDocument: 'after' },
    )
      .lean<Refund>()
      .exec();
    if (!updated) throw AppError.badRequest('This refund is already processed or does not exist');
    await this.afterProcessed(updated, actor);
    return getDto(id);
  },

  async list({ page, limit, status, bookingId }: ListRefundsQuery) {
    const filter = {
      ...(status && { status }),
      ...(bookingId && { bookingId: new Types.ObjectId(bookingId) }),
    };
    const [items, total] = await Promise.all([
      RefundModel.find(filter)
        .populate(populate)
        .sort({ createdAt: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<Refund[]>()
        .exec(),
      RefundModel.countDocuments(filter).exec(),
    ]);
    return { items: items.map(toRefundDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  countUnsettled: () => RefundModel.countDocuments({ status: { $in: ['pending', 'failed'] } }).exec(),
};
