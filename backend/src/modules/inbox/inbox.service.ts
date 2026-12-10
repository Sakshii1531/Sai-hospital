import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { logger } from '../../core/logger.js';
import { isMailConfigured, sendMail } from '../../infra/mailer.js';
import { userService } from '../users/index.js';
import { InboxModel, type Delivery, type ExternalChannel, type InboxMessage } from './inbox.model.js';
import type {
  DeliveriesQuery,
  InboxDeliveryDto,
  InboxMessageDto,
  MyInboxQuery,
} from './inbox.validators.js';

export interface NotifyInput {
  userId: string;
  event: string;
  title: string;
  body: string;
  link?: string;
  refId?: string;
  /** Outside channels to try besides the in-app message (the hospital's settings decide). */
  channels?: Partial<Record<ExternalChannel, boolean>>;
}

type Populated = { _id: Types.ObjectId; name: string; email: string };

const toDto = (m: InboxMessage): InboxMessageDto => ({
  id: m._id.toString(),
  event: m.event,
  title: m.title,
  body: m.body,
  ...(m.link && { link: m.link }),
  read: Boolean(m.readAt),
  deliveries: m.deliveries.map((d) => ({
    channel: d.channel,
    status: d.status,
    ...(d.error && { error: d.error }),
    attempts: d.attempts,
    at: d.at.toISOString(),
  })),
  createdAt: m.createdAt.toISOString(),
});

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/**
 * One outside channel. Email goes over SMTP (infra/mailer). This codebase has no SMS or WhatsApp
 * provider yet: those are recorded as skipped until one is plugged in here, so the delivery log
 * shows exactly what each patient received.
 */
async function deliver(
  channel: ExternalChannel,
  to: { email?: string; phone?: string },
  m: Pick<InboxMessage, 'title' | 'body'>,
): Promise<Pick<Delivery, 'status' | 'error'>> {
  if (channel === 'email') {
    if (!to.email) return { status: 'skipped', error: 'No email address' };
    if (!isMailConfigured()) return { status: 'skipped', error: 'Email is not configured (SMTP_HOST)' };
    await sendMail({
      to: to.email,
      subject: m.title,
      text: m.body,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a"><h2 style="color:#1e5059">${escapeHtml(m.title)}</h2><p>${escapeHtml(m.body).replaceAll('\n', '<br>')}</p></div>`,
    });
    return { status: 'sent' };
  }
  if (!to.phone) return { status: 'skipped', error: 'No phone number' };
  return { status: 'skipped', error: `No ${channel === 'sms' ? 'SMS' : 'WhatsApp'} provider configured` };
}

/** Tries the outside channels of a message that are pending or failed, and records the outcome. */
async function deliverPending(id: Types.ObjectId) {
  const message = await InboxModel.findById(id).lean<InboxMessage>().exec();
  if (!message) return;
  const user = await userService.getById(message.userId.toString()).catch(() => null);
  for (const d of message.deliveries) {
    if (d.channel === 'in_app' || (d.status !== 'pending' && d.status !== 'failed')) continue;
    let outcome: Pick<Delivery, 'status' | 'error'>;
    try {
      outcome = user
        ? await deliver(d.channel, { email: user.email, phone: user.phone }, message)
        : { status: 'skipped', error: 'Account not found' };
    } catch (err) {
      logger.warn({ err, channel: d.channel, messageId: id.toString() }, 'Notification delivery failed');
      outcome = { status: 'failed', error: err instanceof Error ? err.message.slice(0, 200) : 'Failed' };
    }
    await InboxModel.updateOne(
      { _id: id, 'deliveries.channel': d.channel },
      {
        $set: {
          'deliveries.$.status': outcome.status,
          'deliveries.$.at': new Date(),
          ...(outcome.error ? { 'deliveries.$.error': outcome.error } : {}),
        },
        ...(!outcome.error && { $unset: { 'deliveries.$.error': 1 } }),
        $inc: { 'deliveries.$.attempts': 1 },
      },
    ).exec();
  }
}

export const inboxService = {
  /**
   * Stores the in-app message (awaited, so it is there when the request returns), then sends
   * the outside channels in the background. Never throws: a notification problem must not fail
   * the action that caused it. Failures are recorded on the message for staff to retry.
   */
  async notify(input: NotifyInput): Promise<void> {
    try {
      const external = (['email', 'sms', 'whatsapp'] as const).filter((c) => input.channels?.[c]);
      const created = await InboxModel.create({
        userId: input.userId,
        event: input.event,
        title: input.title,
        body: input.body,
        ...(input.link && { link: input.link }),
        ...(input.refId && { refId: input.refId }),
        deliveries: [
          { channel: 'in_app' as const, status: 'sent' as const, attempts: 1 },
          ...external.map((channel) => ({ channel, status: 'pending' as const, attempts: 0 })),
        ],
      });
      if (external.length) {
        deliverPending(created._id).catch((err: unknown) =>
          logger.error({ err }, 'Notification delivery crashed'),
        );
      }
    } catch (err) {
      logger.error({ err, event: input.event }, 'Could not store a notification');
    }
  },

  async listMine(userId: string, { page, limit, unread }: MyInboxQuery) {
    const filter = { userId, ...(unread !== undefined && { readAt: { $exists: !unread } }) };
    const [items, total] = await Promise.all([
      InboxModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<InboxMessage[]>()
        .exec(),
      InboxModel.countDocuments(filter).exec(),
    ]);
    return { items: items.map(toDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async unreadCount(userId: string) {
    return { unread: await InboxModel.countDocuments({ userId, readAt: { $exists: false } }).exec() };
  },

  async markRead(userId: string, id: string) {
    const updated = await InboxModel.findOneAndUpdate(
      { _id: id, userId },
      { $set: { readAt: new Date() } },
      { returnDocument: 'after' },
    )
      .lean<InboxMessage>()
      .exec();
    if (!updated) throw AppError.notFound('Notification not found');
    return toDto(updated);
  },

  async markAllRead(userId: string) {
    await InboxModel.updateMany({ userId, readAt: { $exists: false } }, { readAt: new Date() }).exec();
    return this.unreadCount(userId);
  },

  /** Admin: messages with a delivery in the given state (default: failed), newest first. */
  async deliveries({ page, limit, status = 'failed' }: DeliveriesQuery) {
    const filter = { deliveries: { $elemMatch: { channel: { $ne: 'in_app' }, status } } };
    const [items, total] = await Promise.all([
      InboxModel.find(filter)
        .populate('userId', 'name email')
        .sort({ createdAt: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<InboxMessage[]>()
        .exec(),
      InboxModel.countDocuments(filter).exec(),
    ]);
    return {
      items: items.map((m): InboxDeliveryDto => {
        const user = m.userId as unknown as Populated | null;
        return {
          ...toDto(m),
          user: user
            ? { id: user._id.toString(), name: user.name, email: user.email }
            : { id: '', name: '', email: '' },
        };
      }),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  /** Admin: tries the failed channels of a message again (awaited, so the result is current). */
  async retry(id: string) {
    const message = await InboxModel.findById(id).lean<InboxMessage>().exec();
    if (!message) throw AppError.notFound('Notification not found');
    if (!message.deliveries.some((d) => d.status === 'failed'))
      throw AppError.badRequest('Nothing failed: there is nothing to retry');
    await deliverPending(message._id);
    return toDto((await InboxModel.findById(id).lean<InboxMessage>().exec())!);
  },

  /** For other modules' tests and views: messages about one record. */
  async forRecord(refId: string) {
    const items = await InboxModel.find({ refId }).sort({ createdAt: 1 }).lean<InboxMessage[]>().exec();
    return items.map(toDto);
  },
};
