import { Schema, model, type Types } from 'mongoose';

export interface Branch {
  _id: Types.ObjectId;
  name: string;
  code: string;
  address: string;
  city: string;
  phone: string;
  /** Opening hours as patients read them, e.g. "Mon–Sat, 8 AM – 9 PM". */
  timings?: string;
  /** Where the branch is, so the website can pick the one nearest to the patient. Both or neither. */
  latitude?: number | null;
  longitude?: number | null;
  /** The branch shown when the patient's location isn't known. At most one branch has it. */
  isPrimary?: boolean;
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
    timings: { type: String, trim: true, maxlength: 120 },
    latitude: { type: Number, min: -90, max: 90, default: null },
    longitude: { type: Number, min: -180, max: 180, default: null },
    isPrimary: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export const BranchModel = model<Branch>('Branch', branchSchema);
