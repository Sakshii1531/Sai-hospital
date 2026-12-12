import { Schema, model, type Types } from 'mongoose';

export const OTP_PURPOSES = ['sign_in', 'delete_account'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

/**
 * A one-time code texted to a mobile. Only an HMAC of the code is stored. Kept for an hour after
 * it was sent (so sends per hour can be counted), then removed by MongoDB.
 */
export interface OtpChallenge {
  _id: Types.ObjectId;
  /** As stored on accounts (core/mobile.ts): "9876543210", or "+14155550100" outside India. */
  mobile: string;
  purpose: OtpPurpose;
  codeHash: string;
  /** The code stops working after this. */
  expiresAt: Date;
  /** Wrong codes entered so far. */
  attempts: number;
  /** Set once the right code was entered: it can't be used again. */
  verifiedAt?: Date;
  /** Sign-in for a new number: lets the patient finish signing up (name, terms) once. */
  signupTokenHash?: string;
  signupExpiresAt?: Date;
  createdAt: Date;
}

const otpSchema = new Schema<OtpChallenge>(
  {
    mobile: { type: String, required: true },
    purpose: { type: String, enum: OTP_PURPOSES, required: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0 },
    verifiedAt: { type: Date },
    signupTokenHash: { type: String, index: { sparse: true } },
    signupExpiresAt: { type: Date },
    createdAt: { type: Date, default: () => new Date(), expires: 60 * 60 },
  },
  { versionKey: false },
);
otpSchema.index({ mobile: 1, purpose: 1, createdAt: -1 });

export const OtpChallengeModel = model<OtpChallenge>('OtpChallenge', otpSchema);
