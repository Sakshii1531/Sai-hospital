import { Schema, model, type Types } from 'mongoose';

/** The address fields shared by saved addresses and the copy kept on a booking. */
export interface AddressFields {
  label: string;
  houseNo: string;
  street: string;
  locality: string;
  city: string;
  state?: string;
  pincode: string;
  landmark?: string;
}

/** A home address a patient saved for sample collection. */
export interface PatientAddress extends AddressFields {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const addressFieldDefinitions = {
  label: { type: String, required: true, trim: true },
  houseNo: { type: String, required: true, trim: true },
  street: { type: String, required: true, trim: true },
  locality: { type: String, required: true, trim: true },
  city: { type: String, required: true, trim: true },
  state: { type: String, trim: true },
  pincode: { type: String, required: true, trim: true },
  landmark: { type: String, trim: true },
};

const addressSchema = new Schema<PatientAddress>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    ...addressFieldDefinitions,
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const PatientAddressModel = model<PatientAddress>('PatientAddress', addressSchema);
