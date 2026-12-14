/**
 * How long a refresh token still works after it was exchanged. A page closed, reloaded or cut off
 * while the exchange was under way never receives the new cookie and sends the old one again: that
 * is the same browser, not a thief. Anything later is treated as a stolen copy.
 */
export const REFRESH_GRACE_MS = 30_000;

import { SessionModel, type Session } from './session.model.js';

export const sessionRepository = {
  async create(data: {
    userId: string;
    jti: string;
    family: string;
    expiresAt: Date;
    userAgent?: string;
    ip?: string;
  }) {
    await SessionModel.create(data);
  },

  /**
   * Marks the session used and returns it; also returns one that was used within the grace period.
   * Null: unknown, or used longer ago. MongoDB removes used sessions by `expiresAt`, but only about
   * once a minute, so the time is checked here too.
   */
  async consume(jti: string, userId: string, now = new Date()) {
    const used = await SessionModel.findOneAndUpdate(
      { jti, userId, rotatedAt: { $exists: false } },
      { $set: { rotatedAt: now, expiresAt: new Date(now.getTime() + REFRESH_GRACE_MS) } },
    )
      .lean<Session>()
      .exec();
    if (used) return used;
    return SessionModel.findOne({
      jti,
      userId,
      rotatedAt: { $gte: new Date(now.getTime() - REFRESH_GRACE_MS) },
    })
      .lean<Session>()
      .exec();
  },

  /** Signing out: the session, and any token of the same sign-in still in its grace period. */
  async endSession(jti: string) {
    const session = await SessionModel.findOneAndDelete({ jti }).lean<Session>().exec();
    if (session?.family) await SessionModel.deleteMany({ family: session.family }).exec();
  },

  async deleteAllForUser(userId: string) {
    await SessionModel.deleteMany({ userId }).exec();
  },
};
