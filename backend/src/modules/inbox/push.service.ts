import { env } from '../../config/env.js';
import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { isPanelUser } from '../../core/middleware/authenticate.js';
import { isPushConfigured, sendPush, type PushContent } from '../../infra/push.js';
import { PushSubscriptionModel, type PushSubscription } from './push-subscription.model.js';
import type { PushConfigDto, SubscribePushInput } from './inbox.validators.js';

/** Phones and computers one person gets notifications on; the oldest make room for new ones. */
const MAX_DEVICES = 10;

const panelOf = (user: AuthUser) => (isPanelUser(user) ? 'admin' : 'patient');

export const pushService = {
  config(): PushConfigDto {
    return { publicKey: isPushConfigured() ? env.VAPID_PUBLIC_KEY! : null };
  },

  async subscribe(user: AuthUser, { endpoint, keys }: SubscribePushInput) {
    if (!isPushConfigured()) throw AppError.badRequest('Notifications are not available right now');
    await PushSubscriptionModel.updateOne(
      { endpoint, panel: panelOf(user) },
      { $set: { userId: user.id, keys } },
      { upsert: true, runValidators: true },
    ).exec();
    const extra = await PushSubscriptionModel.find({ userId: user.id }, { _id: 1 })
      .sort({ updatedAt: -1 })
      .skip(MAX_DEVICES)
      .lean()
      .exec();
    if (extra.length)
      await PushSubscriptionModel.deleteMany({ _id: { $in: extra.map((s) => s._id) } }).exec();
  },

  async unsubscribe(user: AuthUser, endpoint: string) {
    // Whoever is signed in on this browser now: the address itself is known to nobody else.
    await PushSubscriptionModel.deleteOne({ endpoint, panel: panelOf(user) }).exec();
  },

  /** Every device: signed out everywhere, or the account is gone. */
  async forgetUser(userId: string) {
    await PushSubscriptionModel.deleteMany({ userId }).exec();
  },

  async hasDevices(userId: string) {
    return isPushConfigured() && (await PushSubscriptionModel.exists({ userId })) !== null;
  },

  /** To every device of the person. Throws only when none could be reached and one may be later. */
  async send(userId: string, content: PushContent): Promise<'sent' | 'no_device'> {
    const devices = await PushSubscriptionModel.find({ userId }).lean<PushSubscription[]>().exec();
    const results = await Promise.allSettled(
      devices.map(async (device) => {
        const outcome = await sendPush({ endpoint: device.endpoint, keys: device.keys }, content);
        if (outcome === 'gone') await PushSubscriptionModel.deleteOne({ _id: device._id }).exec();
        return outcome;
      }),
    );
    if (results.some((r) => r.status === 'fulfilled' && r.value === 'sent')) return 'sent';
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
    return 'no_device';
  },
};
