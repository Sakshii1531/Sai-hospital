import { Schema, model, type Types } from 'mongoose';

export const RELATIONS = ['spouse', 'child', 'parent', 'sibling', 'grandparent', 'other'] as const;
export type Relation = (typeof RELATIONS)[number];

export const GENDERS = ['male', 'female', 'other'] as const;
export type Gender = (typeof GENDERS)[number];

/**
 * Someone a patient books visits and tests for (a child, a parent...). They have no login of
 * their own; the account holder manages them.
 */
export interface FamilyMember {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  relation: Relation;
  dateOfBirth?: string;
  gender?: Gender;
  phone?: string;
  createdAt: Date;
  updatedAt: Date;
}

const familyMemberSchema = new Schema<FamilyMember>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    relation: { type: String, enum: RELATIONS, required: true },
    dateOfBirth: { type: String },
    gender: { type: String, enum: GENDERS },
    phone: { type: String, trim: true },
  },
  { timestamps: true },
);

export const FamilyMemberModel = model<FamilyMember>('FamilyMember', familyMemberSchema);

/** Who a visit or test order is for, copied at booking so later edits don't rewrite history. */
export interface ForPerson {
  memberId: Types.ObjectId;
  name: string;
  relation: Relation;
}

export const forPersonSchema = new Schema<ForPerson>(
  {
    memberId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    relation: { type: String, enum: RELATIONS, required: true },
  },
  { _id: false },
);
