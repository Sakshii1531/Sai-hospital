import { Schema, model, type Types } from 'mongoose';

import type { PaymentPurpose } from '../payments/index.js';

export const LEAD_SERVICES = [
  'doctor',
  'video',
  'hospital',
  'home_visit',
  'lab_test',
  'home_sample',
] as const;
export type LeadService = (typeof LEAD_SERVICES)[number];

/** How far the visitor got: the step of the booking form they were last on. */
export const LEAD_STEPS = ['details', 'service', 'schedule', 'membership', 'payment'] as const;
export type LeadStep = (typeof LEAD_STEPS)[number];

/** lost: paid, but the time had gone meanwhile, so the money went back. */
export type LeadPayment = 'pending' | 'failed' | 'lost';

/** Someone who started booking and gave their contact details. Converted once the booking is confirmed. */
export interface Lead {
  _id: Types.ObjectId;
  /** The browser's run through the form. The newest one, when the same phone comes back. */
  sessionId: string;
  /** Digits as patients' mobiles are stored, so the same phone is always the same lead. */
  phone: string;
  name: string;
  fatherName?: string;
  age?: number;
  dateOfBirth?: string;
  address?: string;
  illness?: string;
  serviceType?: LeadService;
  doctorId?: Types.ObjectId;
  departmentId?: Types.ObjectId;
  branchId?: Types.ObjectId;
  testIds?: Types.ObjectId[];
  pincode?: string;
  date?: string;
  time?: string;
  step: LeadStep;
  /** The account, once they signed in. */
  userId?: Types.ObjectId;
  /** The booking made but not paid yet (or paid: the one that converted it). */
  booking?: { purpose: PaymentPurpose; referenceId: Types.ObjectId; amount: number; holdUntil?: Date };
  payment?: LeadPayment;
  status: 'open' | 'converted' | 'closed';
  /** How many times they started over without finishing. */
  attempts: number;
  contactedAt?: Date;
  note?: string;
  lastActivityAt: Date;
  convertedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const leadSchema = new Schema<Lead>(
  {
    sessionId: { type: String, required: true },
    phone: { type: String, required: true },
    name: { type: String, required: true },
    fatherName: { type: String },
    age: { type: Number },
    dateOfBirth: { type: String },
    address: { type: String },
    illness: { type: String },
    serviceType: { type: String, enum: LEAD_SERVICES },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch' },
    testIds: { type: [{ type: Schema.Types.ObjectId, ref: 'DiagnosticTest' }], default: undefined },
    pincode: { type: String },
    date: { type: String },
    time: { type: String },
    step: { type: String, enum: LEAD_STEPS, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    booking: {
      type: new Schema(
        {
          purpose: { type: String, required: true },
          referenceId: { type: Schema.Types.ObjectId, required: true },
          amount: { type: Number, required: true },
          holdUntil: { type: Date },
        },
        { _id: false },
      ),
      default: undefined,
    },
    payment: { type: String, enum: ['pending', 'failed', 'lost'] },
    status: { type: String, enum: ['open', 'converted', 'closed'], default: 'open' },
    attempts: { type: Number, default: 1 },
    contactedAt: { type: Date },
    note: { type: String },
    lastActivityAt: { type: Date, required: true },
    convertedAt: { type: Date },
  },
  { timestamps: true },
);

// One open lead per phone, even when two tabs save at the same moment.
leadSchema.index(
  { phone: 1 },
  { unique: true, partialFilterExpression: { status: 'open' }, name: 'one_open_lead_per_phone' },
);
leadSchema.index({ sessionId: 1 });
leadSchema.index({ 'booking.referenceId': 1 }, { sparse: true });
leadSchema.index({ userId: 1 }, { sparse: true });
leadSchema.index({ status: 1, lastActivityAt: -1 });

export const LeadModel = model<Lead>('Lead', leadSchema);
