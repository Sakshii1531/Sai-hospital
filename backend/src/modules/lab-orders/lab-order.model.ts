import { Schema, model, type Types } from 'mongoose';

import { forPersonSchema, type ForPerson } from '../family/index.js';

export const LAB_ORDER_STATUSES = [
  'ordered',
  'sample_collected',
  'processing',
  'report_ready',
  'cancelled',
] as const;
export type LabOrderStatus = (typeof LAB_ORDER_STATUSES)[number];

export const LAB_PAYMENT_STATUSES = ['unpaid', 'paid', 'refunded'] as const;
export type LabPaymentStatus = (typeof LAB_PAYMENT_STATUSES)[number];

/** Test details are copied at order time, so catalogue price changes don't alter past orders. */
export interface LabOrderItem {
  testId: Types.ObjectId;
  name: string;
  code: string;
  category: string;
  price: number;
}

export interface LabReport {
  _id: Types.ObjectId;
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  provider: 'cloudinary' | 'local';
  uploadedBy: Types.ObjectId;
  uploadedAt: Date;
}

export interface LabOrder {
  _id: Types.ObjectId;
  orderNo: string;
  patientId: Types.ObjectId;
  /** Set when the tests are for one of the patient's family members. */
  forPerson?: ForPerson;
  branchId: Types.ObjectId;
  items: LabOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  membershipId?: Types.ObjectId;
  /** Day the patient plans to visit for sample collection / scan (hospital date). */
  date: string;
  status: LabOrderStatus;
  paymentStatus: LabPaymentStatus;
  reports: LabReport[];
  notes?: string;
  cancelReason?: string;
  bookedBy: 'patient' | 'admin';
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<LabOrderItem>(
  {
    testId: { type: Schema.Types.ObjectId, ref: 'DiagnosticTest', required: true },
    name: { type: String, required: true },
    code: { type: String, required: true },
    category: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const reportSchema = new Schema<LabReport>({
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  storageKey: { type: String, required: true },
  provider: { type: String, enum: ['cloudinary', 'local'], required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: () => new Date() },
});

const labOrderSchema = new Schema<LabOrder>(
  {
    orderNo: { type: String, required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    items: { type: [itemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    membershipId: { type: Schema.Types.ObjectId, ref: 'Membership' },
    date: { type: String, required: true },
    status: { type: String, enum: LAB_ORDER_STATUSES, default: 'ordered' },
    paymentStatus: { type: String, enum: LAB_PAYMENT_STATUSES, default: 'unpaid' },
    reports: { type: [reportSchema], default: [] },
    notes: { type: String, trim: true },
    cancelReason: { type: String, trim: true },
    bookedBy: { type: String, enum: ['patient', 'admin'], required: true },
  },
  { timestamps: true },
);

labOrderSchema.index({ patientId: 1, createdAt: -1 });
labOrderSchema.index({ branchId: 1, date: 1, status: 1 });
labOrderSchema.index({ status: 1, createdAt: -1 });

export const LabOrderModel = model<LabOrder>('LabOrder', labOrderSchema);
