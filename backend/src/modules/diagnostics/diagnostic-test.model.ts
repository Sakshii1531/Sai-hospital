import { Schema, model, type Types } from 'mongoose';

/** One orderable test in the diagnostics catalogue (pathology, radiology, ...). */
export interface DiagnosticTest {
  _id: Types.ObjectId;
  name: string;
  code: string;
  category: string;
  description?: string;
  sampleType?: string;
  preparation?: string;
  turnaroundHours: number;
  price: number;
  branchIds: Types.ObjectId[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const diagnosticTestSchema = new Schema<DiagnosticTest>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true, unique: true },
    category: { type: String, required: true, trim: true, index: true },
    description: { type: String, trim: true },
    sampleType: { type: String, trim: true },
    preparation: { type: String, trim: true },
    turnaroundHours: { type: Number, required: true, min: 0 },
    price: { type: Number, required: true, min: 0 },
    branchIds: [{ type: Schema.Types.ObjectId, ref: 'Branch', index: true }],
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export const DiagnosticTestModel = model<DiagnosticTest>('DiagnosticTest', diagnosticTestSchema);
