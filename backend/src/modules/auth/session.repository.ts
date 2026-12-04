import { SessionModel, type Session } from './session.model.js';

export const sessionRepository = {
  async create(data: { userId: string; jti: string; expiresAt: Date; userAgent?: string; ip?: string }) {
    await SessionModel.create(data);
  },

  /** Atomically removes and returns the session, so two requests can't both rotate it. */
  consume(jti: string, userId: string) {
    return SessionModel.findOneAndDelete({ jti, userId }).lean<Session>().exec();
  },

  async deleteByJti(jti: string) {
    await SessionModel.deleteOne({ jti }).exec();
  },

  async deleteAllForUser(userId: string) {
    await SessionModel.deleteMany({ userId }).exec();
  },
};
