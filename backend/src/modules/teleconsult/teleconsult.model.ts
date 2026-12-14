import { Schema, model, type Types } from 'mongoose';

/**
 * awaiting_payment:   slot held while the patient pays online (until holdExpiresAt)
 * expired:            the payment failed or never came in; the slot was released
 * scheduled:          paid (or free) and confirmed
 * waiting:            the patient is in the virtual waiting room, the doctor hasn't joined
 * in_progress:        both have joined; the call runs (and may be rejoined after a disconnection)
 * completed:          the doctor marked it completed
 * missed:             the patient never joined
 * doctor_unavailable: the doctor could not take it (marked, or never joined while the patient
 *                     waited): the patient may reschedule free of charge or cancel for a full refund
 * cancelled:          by the patient or the hospital (refund per the hospital's policy)
 */
export const CONSULTATION_STATUSES = [
  'awaiting_payment',
  'expired',
  'scheduled',
  'waiting',
  'in_progress',
  'completed',
  'missed',
  'doctor_unavailable',
  'cancelled',
] as const;
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

export const PARTICIPANTS = ['patient', 'doctor'] as const;
export type Participant = (typeof PARTICIPANTS)[number];

/** none: nothing to refund · pending: being sent · processed: sent through the gateway · manual: to hand back at the counter · failed: retry */
export const REFUND_STATUSES = ['none', 'pending', 'processed', 'manual', 'failed'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export interface ConsultationAttachment {
  _id: Types.ObjectId;
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  provider: 'cloudinary' | 'local';
  uploadedAt: Date;
}

export interface ConsultationRefund {
  amount: number;
  percent: number;
  status: RefundStatus;
  reason: string;
  provider?: 'razorpay' | 'mock' | 'manual';
  refundId?: string;
  error?: string;
  requestedAt: Date;
  processedAt?: Date;
}

export interface ConsultationEvent {
  at: Date;
  type: string;
  by: 'patient' | 'doctor' | 'staff' | 'system';
  note?: string;
}

export interface Consultation {
  _id: Types.ObjectId;
  appointmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  status: ConsultationStatus;
  /** Copied from the appointment (and kept in step on reschedule) for sweeps and lists. */
  startsAt: Date;
  endsAt: Date;
  holdExpiresAt?: Date;
  /** An unpaid booking whose time ran out, put away by the patient (the hospital still sees it). */
  discardedAt?: Date;
  /** The gateway reported a failed attempt, and none has succeeded since. */
  paymentFailedAt?: Date;
  symptoms: string;
  concerns?: string;
  attachments: ConsultationAttachment[];
  patientJoinedAt?: Date;
  doctorJoinedAt?: Date;
  patientLastSeenAt?: Date | null;
  doctorLastSeenAt?: Date | null;
  startedAt?: Date;
  completedAt?: Date;
  /** Running number of the signalling messages (offer / answer / ICE candidates). */
  signalSeq: number;
  reminderSentAt?: Date;
  /** The doctor's private notes (not shown to the patient). */
  doctorNotes?: string;
  unavailableReason?: string;
  cancelReason?: string;
  cancelledBy?: 'patient' | 'staff' | 'system';
  /** After the doctor was unavailable: the next move doesn't count toward the patient's limit. */
  freeReschedule: boolean;
  refund?: ConsultationRefund;
  events: ConsultationEvent[];
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<ConsultationAttachment>({
  fileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  storageKey: { type: String, required: true },
  provider: { type: String, enum: ['cloudinary', 'local'], required: true },
  uploadedAt: { type: Date, default: () => new Date() },
});

const refundSchema = new Schema<ConsultationRefund>(
  {
    amount: { type: Number, required: true, min: 0 },
    percent: { type: Number, required: true, min: 0, max: 100 },
    status: { type: String, enum: REFUND_STATUSES, required: true },
    reason: { type: String, required: true },
    provider: { type: String, enum: ['razorpay', 'mock', 'manual'] },
    refundId: { type: String },
    error: { type: String },
    requestedAt: { type: Date, required: true },
    processedAt: { type: Date },
  },
  { _id: false },
);

const consultationSchema = new Schema<Consultation>(
  {
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    status: { type: String, enum: CONSULTATION_STATUSES, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    holdExpiresAt: { type: Date },
    discardedAt: { type: Date },
    paymentFailedAt: { type: Date },
    symptoms: { type: String, required: true, trim: true },
    concerns: { type: String, trim: true },
    attachments: { type: [attachmentSchema], default: [] },
    patientJoinedAt: { type: Date },
    doctorJoinedAt: { type: Date },
    patientLastSeenAt: { type: Date },
    doctorLastSeenAt: { type: Date },
    startedAt: { type: Date },
    completedAt: { type: Date },
    signalSeq: { type: Number, default: 0 },
    reminderSentAt: { type: Date },
    doctorNotes: { type: String, trim: true },
    unavailableReason: { type: String, trim: true },
    cancelReason: { type: String, trim: true },
    cancelledBy: { type: String, enum: ['patient', 'staff', 'system'] },
    freeReschedule: { type: Boolean, default: false },
    refund: { type: refundSchema, default: undefined },
    events: {
      type: [
        new Schema<ConsultationEvent>(
          {
            at: { type: Date, default: () => new Date() },
            type: { type: String, required: true },
            by: { type: String, enum: ['patient', 'doctor', 'staff', 'system'], required: true },
            note: { type: String },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true },
);

consultationSchema.index({ patientId: 1, startsAt: -1 });
consultationSchema.index({ doctorId: 1, startsAt: 1 });
consultationSchema.index({ status: 1, startsAt: 1 });

export const ConsultationModel = model<Consultation>('Consultation', consultationSchema);

// --- Prescriptions --------------------------------------------------------------------------

export interface PrescribedMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

export interface RecommendedTest {
  /** The test in the hospital's catalogue, when it is one of theirs. */
  testId?: Types.ObjectId;
  name: string;
  instructions?: string;
}

/** What a doctor prescribes, whether after a video consultation or a hospital visit. */
export interface PrescriptionContent {
  diagnosis: string;
  complaints?: string;
  medicines: PrescribedMedicine[];
  tests: RecommendedTest[];
  advice?: string;
  followUpDate?: string;
}

export interface Prescription extends PrescriptionContent {
  _id: Types.ObjectId;
  consultationId: Types.ObjectId;
  appointmentId: Types.ObjectId;
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  /** Who it is for: the account holder's name, or a family member's. */
  patientName: string;
  /** Goes up on each amendment. */
  version: number;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const prescriptionContent = {
  diagnosis: { type: String, required: true, trim: true },
  complaints: { type: String, trim: true },
  medicines: {
    type: [
      new Schema<PrescribedMedicine>(
        {
          name: { type: String, required: true, trim: true },
          dosage: { type: String, required: true, trim: true },
          frequency: { type: String, required: true, trim: true },
          duration: { type: String, required: true, trim: true },
          instructions: { type: String, trim: true },
        },
        { _id: false },
      ),
    ],
    default: [],
  },
  tests: {
    type: [
      new Schema<RecommendedTest>(
        {
          testId: { type: Schema.Types.ObjectId, ref: 'DiagnosticTest' },
          name: { type: String, required: true, trim: true },
          instructions: { type: String, trim: true },
        },
        { _id: false },
      ),
    ],
    default: [],
  },
  advice: { type: String, trim: true },
  followUpDate: { type: String },
};

const prescriptionSchema = new Schema<Prescription>(
  {
    consultationId: { type: Schema.Types.ObjectId, ref: 'Consultation', required: true, unique: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
    patientName: { type: String, required: true },
    ...prescriptionContent,
    version: { type: Number, default: 1 },
    issuedAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export const PrescriptionModel = model<Prescription>('Prescription', prescriptionSchema);

// --- WebRTC signalling --------------------------------------------------------------------------

export const SIGNAL_TYPES = ['ready', 'offer', 'answer', 'candidate', 'hangup'] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

/** One signalling message from one side to the other. Removed after two hours. */
export interface Signal {
  _id: Types.ObjectId;
  consultationId: Types.ObjectId;
  seq: number;
  from: Participant;
  to: Participant;
  type: SignalType;
  payload?: string;
  createdAt: Date;
}

const signalSchema = new Schema<Signal>(
  {
    consultationId: { type: Schema.Types.ObjectId, required: true },
    seq: { type: Number, required: true },
    from: { type: String, enum: PARTICIPANTS, required: true },
    to: { type: String, enum: PARTICIPANTS, required: true },
    type: { type: String, enum: SIGNAL_TYPES, required: true },
    payload: { type: String },
    createdAt: { type: Date, default: () => new Date(), expires: 2 * 60 * 60 },
  },
  { versionKey: false },
);
signalSchema.index({ consultationId: 1, to: 1, seq: 1 });

export const SignalModel = model<Signal>('ConsultationSignal', signalSchema);

// --- Settings (one document) ----------------------------------------------------------------

export interface TeleconsultSettings {
  _id: Types.ObjectId;
  key: 'teleconsult';
  enabled: boolean;
  minNoticeMinutes: number;
  paymentHoldMinutes: number;
  reminderMinutesBefore: number;
  joinOpensMinutesBefore: number;
  graceMinutes: number;
  fullRefundHoursBefore: number;
  lateCancelRefundPercent: number;
  missedRefundPercent: number;
  rescheduleAfterMissed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const settingsSchema = new Schema<TeleconsultSettings>(
  {
    key: { type: String, enum: ['teleconsult'], required: true, unique: true },
    enabled: { type: Boolean },
    minNoticeMinutes: { type: Number },
    paymentHoldMinutes: { type: Number },
    reminderMinutesBefore: { type: Number },
    joinOpensMinutesBefore: { type: Number },
    graceMinutes: { type: Number },
    fullRefundHoursBefore: { type: Number },
    lateCancelRefundPercent: { type: Number },
    missedRefundPercent: { type: Number },
    rescheduleAfterMissed: { type: Boolean },
  },
  { timestamps: true },
);

export const TeleconsultSettingsModel = model<TeleconsultSettings>('TeleconsultSettings', settingsSchema);
