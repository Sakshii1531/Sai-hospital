import { Schema } from 'mongoose';

/**
 * The patient's details as typed on the booking form, kept on the booking: they can differ from
 * the account's profile (someone else's phone, a relative), and must not change when it does.
 */
export interface Intake {
  name: string;
  fatherName: string;
  /** On the day of booking. */
  age: number;
  /** Only when the patient gave it: an age alone is never turned into a made-up birthday. */
  dateOfBirth?: string;
  phone: string;
  address: string;
  illness: string;
}

export const intakeSubSchema = new Schema<Intake>(
  {
    name: { type: String, required: true },
    fatherName: { type: String, required: true },
    age: { type: Number, required: true, min: 0 },
    dateOfBirth: { type: String },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    illness: { type: String, required: true },
  },
  { _id: false },
);
