import { Schema, model, type Types } from 'mongoose';

/**
 * One document per valid refresh token (i.e. per signed-in device).
 * Rotation deletes it and creates the next one, so each refresh token works once.
 */
export interface Session {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  /** The refresh JWT's `jti` claim. */
  jti: string;
  expiresAt: Date;
  userAgent?: string;
  ip?: string;
  createdAt: Date;
}

const sessionSchema = new Schema<Session>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    jti: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    userAgent: String,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// MongoDB deletes expired sessions automatically.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = model<Session>('Session', sessionSchema);
