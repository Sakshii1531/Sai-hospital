import { Schema, model, type Types } from 'mongoose';

import { forPersonSchema, type ForPerson } from '../family/index.js';

export const APPOINTMENT_STATUSES = ['booked', 'checked_in', 'completed', 'cancelled', 'no_show'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** `waived`: nothing to pay (e.g. a free consultation from a membership). */
export const PAYMENT_STATUSES = ['unpaid', 'paid', 'waived', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface Appointment {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  /** Set when the visit is for one of the patient's family members, not the account holder. */
  forPerson?: ForPerson;
  doctorId: Types.ObjectId;
  branchId: Types.ObjectId;
  departmentId: Types.ObjectId;
  /** Hospital-local calendar date ("2026-12-09"), for daily queues and tokens. */
  date: string;
  startsAt: Date;
  endsAt: Date;
  token: number;
  /** Doctor's fee at booking time. */
  baseFee: number;
  /** Membership discount in rupees. */
  discount: number;
  /** What the patient pays: baseFee - discount. */
  fee: number;
  /** Membership whose benefit was applied, if any. */
  membershipId?: Types.ObjectId;
  usedFreeConsultation: boolean;
  /** Booked by a member with the priority-appointments benefit: served first. */
  priority: boolean;
  paymentStatus: PaymentStatus;
  status: AppointmentStatus;
  /** True while the appointment occupies its slot; false once cancelled. */
  holdsSlot: boolean;
  notes?: string;
  cancelReason?: string;
  /** How many times the visit was moved to another slot (patients may do this a few times). */
  rescheduleCount: number;
  /** The original slot, kept after the first reschedule. */
  originalStartsAt?: Date;
  /** When the front desk called the patient in to the doctor (the live queue's "now serving"). */
  calledAt?: Date;
  bookedBy: 'patient' | 'admin';
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<Appointment>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    forPerson: { type: forPersonSchema },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
    date: { type: String, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    token: { type: Number, required: true },
    baseFee: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    fee: { type: Number, required: true, min: 0 },
    membershipId: { type: Schema.Types.ObjectId, ref: 'Membership' },
    usedFreeConsultation: { type: Boolean, default: false },
    priority: { type: Boolean, default: false },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'unpaid' },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: 'booked' },
    holdsSlot: { type: Boolean, default: true },
    notes: { type: String, trim: true },
    cancelReason: { type: String, trim: true },
    rescheduleCount: { type: Number, default: 0, min: 0 },
    originalStartsAt: { type: Date },
    calledAt: { type: Date },
    bookedBy: { type: String, enum: ['patient', 'admin'], required: true },
  },
  { timestamps: true },
);

// The database itself guarantees a slot can't be double-booked, even under concurrent requests.
appointmentSchema.index(
  { doctorId: 1, startsAt: 1 },
  { unique: true, partialFilterExpression: { holdsSlot: true }, name: 'one_booking_per_slot' },
);
appointmentSchema.index({ patientId: 1, startsAt: -1 });
appointmentSchema.index({ branchId: 1, date: 1, status: 1 });
appointmentSchema.index({ doctorId: 1, date: 1 });

export const AppointmentModel = model<Appointment>('Appointment', appointmentSchema);
