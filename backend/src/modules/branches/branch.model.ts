import { Schema, model, type Types } from 'mongoose';

export interface Branch {
  _id: Types.ObjectId;
  name: string;
  code: string;
  address: string;
  city: string;
  phone: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const branchSchema = new Schema<Branch>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    code: { type: String, required: true, trim: true, uppercase: true, unique: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export const BranchModel = model<Branch>('Branch', branchSchema);
