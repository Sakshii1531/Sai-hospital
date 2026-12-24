import type { Types } from 'mongoose';

import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { logger } from '../../core/logger.js';
import { live } from '../../infra/live.js';
import { isMailConfigured, sendMail } from '../../infra/mailer.js';
import { userService } from '../users/index.js';
import {
  InboxModel,
  type Delivery,
  type ExternalChannel,
  type InboxMessage,
  type RequestedChannel,
} from './inbox.model.js';
import { pushService } from './push.service.js';
import type { DeliveriesQuery, InboxDeliveryDto, InboxMessageDto, MyInboxQuery } from './inbox.validators.js';

/** A message still unsent after this long was cut short (the server restarted while sending it). */
const STUCK_AFTER_MS = 5 * 60_000;
/** Older than this, a message is no longer news: it is left for staff to send, not sent by itself. */
const RESEND_WITHIN_MS = 24 * 60 * 60_000;
const RESEND_BATCH = 50;

export interface NotifyInput {
  userId: string;
  event: string;
  title: string;
  body: string;
  /** For the phone's lock screen, when `body` says more than belongs there. */
  pushBody?: string;
  link?: string;
  refId?: string;
  /** Outside channels to try besides the in-app message (the hospital's settings decide). */
  channels?: Partial<Record<RequestedChannel, boolean>>;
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

/** The button in an email says what it opens. */
const LINK_LABELS: [RegExp, string][] = [
  [/prescription/, 'View prescription'],
  [/^visit\.|^appointment/, 'View visit'],
  [/^teleconsult|^consultation/, 'View consultation'],
  [/report/, 'View report'],
];
const linkLabel = (event: string) =>
  LINK_LABELS.find(([pattern]) => pattern.test(event))?.[1] ?? 'Open in the app';

/** The message as an email, with a button that opens the page it is about. */
export function messageEmail(m: Pick<InboxMessage, 'event' | 'title' | 'body' | 'link'>) {
  const url = m.link && `${env.APP_URL.replace(/\/$/, '')}${m.link}`;
  const label = linkLabel(m.event);
  const button = url
    ? `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#1e5059;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">${label}</a></p><p style="color:#64748b;font-size:13px">If the button doesn't work, open this link:<br><a href="${escapeHtml(url)}" style="color:#1e5059">${escapeHtml(url)}</a></p>`
    : '';
  return {
    subject: m.title,
    text: url ? `${m.body}\n\n${label}: ${url}` : m.body,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a"><h2 style="color:#1e5059">${escapeHtml(m.title)}</h2><p>${escapeHtml(m.body).replaceAll('\n', '<br>')}</p>${button}</div>`,
  };
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/**
 * One outside channel. Push goes to the person's devices, email over SMTP (infra/mailer). This codebase has no SMS or WhatsApp
 * provider yet: those are recorded as skipped until one is plugged in here, so the delivery log
 * shows exactly what each patient received.
 */
async function deliver(
  channel: ExternalChannel,
  to: { email?: string; phone?: string },
  m: InboxMessage,
): Promise<Pick<Delivery, 'status' | 'error'>> {
  if (channel === 'push') {
    const { title, body, pushBody, link } = m;
    const outcome = await pushService.send(m.userId.toString(), {
      title,
      body: pushBody ?? body,
      ...(link && { link }),
      tag: m._id.toString(),
    });
    return outcome === 'sent'
      ? { status: 'sent' }
      : { status: 'skipped', error: 'Notifications are off on every device' };
  }
  if (channel === 'email') {
    if (!to.email) return { status: 'skipped', error: 'No email address' };
    if (!isMailConfigured()) return { status: 'skipped', error: 'Email is not configured (SMTP_HOST)' };
    await sendMail({ to: to.email, ...messageEmail(m) });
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
      const external: ExternalChannel[] = (['email', 'sms', 'whatsapp'] as const).filter(
        (c) => input.channels?.[c],
      );
      // Whoever switched notifications on gets every message there, first of all.
      if (await pushService.hasDevices(input.userId)) external.unshift('push');
      const created = await InboxModel.create({
        userId: input.userId,
        event: input.event,
        title: input.title,
        body: input.body,
        ...(input.pushBody && { pushBody: input.pushBody }),
        ...(input.link && { link: input.link }),
        ...(input.refId && { refId: input.refId }),
        deliveries: [
          { channel: 'in_app' as const, status: 'sent' as const, attempts: 1 },
          ...external.map((channel) => ({ channel, status: 'pending' as const, attempts: 0 })),
        ],
      });
      // The bell in their open apps shows it at once.
      live.publish([input.userId], [['inbox']]);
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
  async deliveries({ page, limit, status = 'failed', channel, topic }: DeliveriesQuery) {
    const filter = {
      deliveries: { $elemMatch: { channel: channel ?? { $ne: 'in_app' }, status } },
      ...(topic && { event: new RegExp(`^${topic}\\.`) }),
    };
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

  /**
   * Messages whose sending was cut short: sent now, or marked failed once too old, so staff see them.
   * Each one is claimed first, so several servers doing this never send it twice.
   */
  async resendStuck(now = new Date()) {
    const before = new Date(now.getTime() - STUCK_AFTER_MS);
    const stuck = { status: 'pending', at: { $lt: before } } as const;
    const tooOld = new Date(now.getTime() - RESEND_WITHIN_MS);
    await InboxModel.updateMany(
      { createdAt: { $lt: tooOld }, deliveries: { $elemMatch: stuck } },
      {
        $set: {
          'deliveries.$[d].status': 'failed',
          'deliveries.$[d].error': 'Sending was interrupted',
          'deliveries.$[d].at': now,
        },
      },
      { arrayFilters: [{ 'd.status': 'pending', 'd.at': { $lt: before } }] },
    ).exec();
    const found = await InboxModel.find({ createdAt: { $gte: tooOld }, deliveries: { $elemMatch: stuck } })
      .select('_id')
      .sort({ createdAt: 1 })
      .limit(RESEND_BATCH)
      .lean<Pick<InboxMessage, '_id'>[]>()
      .exec();
    let sent = 0;
    for (const { _id } of found) {
      const claimed = await InboxModel.updateOne(
        { _id, deliveries: { $elemMatch: stuck } },
        { $set: { 'deliveries.$[d].at': now } },
        { arrayFilters: [{ 'd.status': 'pending', 'd.at': { $lt: before } }] },
      ).exec();
      if (!claimed.modifiedCount) continue;
      await deliverPending(_id);
      sent += 1;
    }
    return sent;
  },

  /** Account deleted: the messages about them go. */
  async removeAllFor(userId: string) {
    await InboxModel.deleteMany({ userId }).exec();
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
