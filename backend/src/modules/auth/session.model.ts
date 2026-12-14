import { Schema, model, type Types } from 'mongoose';

/**
 * One document per valid refresh token (i.e. per signed-in device).
 * Rotation marks it used and creates the next one, so each refresh token works once (plus a few
 * seconds' grace, see REFRESH_GRACE_MS).
 */
export interface Session {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  /** The refresh JWT's `jti` claim. */
  jti: string;
  /** Shared by every token rotated from one sign-in, so signing out ends them all. */
  family?: string;
  /** When the token was exchanged for the next one. Deleted soon after. */
  rotatedAt?: Date;
  expiresAt: Date;
  userAgent?: string;
  ip?: string;
  createdAt: Date;
}

const sessionSchema = new Schema<Session>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    jti: { type: String, required: true, unique: true },
    family: { type: String, index: true },
    rotatedAt: Date,
    expiresAt: { type: Date, required: true },
    userAgent: String,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// MongoDB deletes expired sessions automatically.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = model<Session>('Session', sessionSchema);
