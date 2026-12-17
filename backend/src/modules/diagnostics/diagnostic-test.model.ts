import { Schema, model, type Types } from 'mongoose';

/**
 * A test that is part of a package, as it was in the catalogue when the package was last saved
 * (refreshed when the test changes). Orders copy it, so the lab knows what to run for a package.
 */
export interface IncludedTest {
  testId: Types.ObjectId;
  name: string;
  code: string;
  sampleType?: string;
  fastingHours?: number;
}

export const includedTestSchema = new Schema<IncludedTest>(
  {
    testId: { type: Schema.Types.ObjectId, ref: 'DiagnosticTest', required: true },
    name: { type: String, required: true },
    code: { type: String, required: true },
    sampleType: { type: String },
    fastingHours: { type: Number },
  },
  { _id: false },
);

/**
 * One orderable test in the diagnostics catalogue (pathology, radiology, ...), or a package of
 * them (e.g. a full body check-up): ordered, priced, paid and collected like one test, at one
 * price. A package's sample types and report time come from its tests.
 */
export interface DiagnosticTest {
  _id: Types.ObjectId;
  name: string;
  code: string;
  category: string;
  description?: string;
  sampleType?: string;
  preparation?: string;
  /** Hours of fasting needed before the sample (0 or unset: none). */
  fastingHours?: number;
  /** Whether a technician can collect the sample at the patient's home. */
  homeCollection: boolean;
  turnaroundHours: number;
  price: number;
  branchIds: Types.ObjectId[];
  /** A package of the tests in `includes` (two or more single tests, never another package). */
  isPackage?: boolean;
  includes?: IncludedTest[];
  /** Shown in "Popular tests & packages" on the website's home page. */
  featured?: boolean;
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
    fastingHours: { type: Number, min: 0, max: 24 },
    homeCollection: { type: Boolean, default: false, index: true },
    turnaroundHours: { type: Number, required: true, min: 0 },
    price: { type: Number, required: true, min: 0 },
    branchIds: [{ type: Schema.Types.ObjectId, ref: 'Branch', index: true }],
    isPackage: { type: Boolean, default: false, index: true },
    includes: { type: [includedTestSchema], default: undefined },
    featured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);
// Packages that contain a test (refreshed when it changes).
diagnosticTestSchema.index({ 'includes.testId': 1 }, { sparse: true });

export const DiagnosticTestModel = model<DiagnosticTest>('DiagnosticTest', diagnosticTestSchema);
