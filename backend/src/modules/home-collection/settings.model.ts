import { Schema, model, type Types } from 'mongoose';

/** Everything a patient (or technician) is told about. Each has a default template. */
export const NOTIFICATION_EVENTS = [
  'booking_confirmed',
  'booking_approved',
  'payment_received',
  'technician_assigned',
  'technician_on_the_way',
  'technician_reached',
  'technician_delayed',
  'sample_collected',
  'collection_failed',
  'booking_rescheduled',
  'reschedule_required',
  'booking_cancelled',
  'booking_rejected',
  'recollection_required',
  'report_ready',
  'refund_processed',
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

/** A PIN code the hospital collects samples in, and the branch whose lab and technicians serve it. */
export interface ServiceArea {
  pincode: string;
  area: string;
  city: string;
  branchId: Types.ObjectId;
  /** Added to the visit charge for far-off areas. */
  extraCharge: number;
  isActive: boolean;
}

export interface SlotWindow {
  start: string;
  end: string;
}

export interface Holiday {
  date: string;
  reason: string;
}

export interface MessageTemplate {
  event: NotificationEvent;
  title: string;
  body: string;
}

/** Home collection rules, edited by admins. One document (key "home_collection"). */
export interface HomeCollectionSettings {
  _id: Types.ObjectId;
  key: 'home_collection';
  enabled: boolean;
  areas: ServiceArea[];
  /** Visit charge in whole rupees, and the bill (after discount) above which it is waived (0: never). */
  collectionCharge: number;
  freeCollectionAbove: number;
  /** GST on the whole bill, percent. */
  taxPercent: number;
  /** Daily collection windows, hospital time. */
  slots: SlotWindow[];
  /** Most bookings per window per branch (technicians on duty may lower it further). */
  slotCapacity: number;
  /** 0 = Sunday. */
  workingDays: number[];
  holidays: Holiday[];
  maxDaysAhead: number;
  /** A window can be booked until this many minutes before it starts. */
  minLeadMinutes: number;
  /** Online payments must be completed within this many minutes, or the slot is released. */
  paymentHoldMinutes: number;
  allowOnlinePayment: boolean;
  allowCashOnCollection: boolean;
  /** The technician asks for the code shown in the patient's app before taking the samples. */
  collectionOtp: boolean;
  /** Cancelled at least this many hours ahead: full refund. Later: the fee is kept. */
  freeCancellationHours: number;
  lateCancellationFeePercent: number;
  /** Patients may move a booking until this many hours ahead, at most this many times. */
  rescheduleCutoffHours: number;
  maxReschedules: number;
  /** Shown to patients before they pay. */
  refundPolicyText?: string;
  channels: { email: boolean; sms: boolean; whatsapp: boolean };
  /** Overrides of the default wording, per event. */
  templates: MessageTemplate[];
  createdAt: Date;
  updatedAt: Date;
}

const areaSchema = new Schema<ServiceArea>(
  {
    pincode: { type: String, required: true },
    area: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    extraCharge: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { _id: false },
);

const settingsSchema = new Schema<HomeCollectionSettings>(
  {
    key: { type: String, enum: ['home_collection'], required: true, unique: true },
    enabled: { type: Boolean },
    areas: { type: [areaSchema], default: undefined },
    collectionCharge: { type: Number, min: 0 },
    freeCollectionAbove: { type: Number, min: 0 },
    taxPercent: { type: Number, min: 0, max: 28 },
    slots: {
      type: [new Schema<SlotWindow>({ start: String, end: String }, { _id: false })],
      default: undefined,
    },
    slotCapacity: { type: Number, min: 1 },
    workingDays: { type: [Number], default: undefined },
    holidays: {
      type: [new Schema<Holiday>({ date: String, reason: String }, { _id: false })],
      default: undefined,
    },
    maxDaysAhead: { type: Number, min: 1 },
    minLeadMinutes: { type: Number, min: 0 },
    paymentHoldMinutes: { type: Number, min: 5 },
    allowOnlinePayment: { type: Boolean },
    allowCashOnCollection: { type: Boolean },
    collectionOtp: { type: Boolean },
    freeCancellationHours: { type: Number, min: 0 },
    lateCancellationFeePercent: { type: Number, min: 0, max: 100 },
    rescheduleCutoffHours: { type: Number, min: 0 },
    maxReschedules: { type: Number, min: 0 },
    refundPolicyText: { type: String, trim: true },
    channels: {
      type: new Schema({ email: Boolean, sms: Boolean, whatsapp: Boolean }, { _id: false }),
      default: undefined,
    },
    templates: {
      type: [
        new Schema<MessageTemplate>(
          { event: { type: String, enum: NOTIFICATION_EVENTS }, title: String, body: String },
          { _id: false },
        ),
      ],
      default: undefined,
    },
  },
  { timestamps: true },
);

export const HomeCollectionSettingsModel = model<HomeCollectionSettings>(
  'HomeCollectionSettings',
  settingsSchema,
);
