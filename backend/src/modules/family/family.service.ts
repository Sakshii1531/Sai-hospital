import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { FamilyMemberModel, type FamilyMember, type ForPerson } from './family.model.js';
import {
  MAX_FAMILY_MEMBERS,
  type CreateFamilyMemberInput,
  type FamilyMemberDto,
  type ForMemberDto,
  type UpdateFamilyMemberInput,
} from './family.validators.js';

const toDto = (m: FamilyMember): FamilyMemberDto => ({
  id: m._id.toString(),
  name: m.name,
  relation: m.relation,
  ...(m.dateOfBirth && { dateOfBirth: m.dateOfBirth }),
  ...(m.gender && { gender: m.gender }),
  ...(m.phone && { phone: m.phone }),
  createdAt: m.createdAt.toISOString(),
});

/** Who a visit / order is for, on its DTO. */
export const toForMemberDto = (p: ForPerson | undefined): ForMemberDto | undefined =>
  p && { id: p.memberId.toString(), name: p.name, relation: p.relation };

async function findOwn(ownerId: string, id: string) {
  const member = await FamilyMemberModel.findOne({ _id: id, ownerId }).lean<FamilyMember>().exec();
  if (!member) throw AppError.notFound('Family member not found');
  return member;
}

export const familyService = {
  /** A member's age and gender details, for the staff who take their sample; null when removed. */
  async profile(memberId: string) {
    const m = await FamilyMemberModel.findById(memberId).lean<FamilyMember>().exec();
    return m ? { dateOfBirth: m.dateOfBirth, gender: m.gender } : null;
  },

  async listMine(ownerId: string) {
    const items = await FamilyMemberModel.find({ ownerId })
      .sort({ createdAt: 1 })
      .lean<FamilyMember[]>()
      .exec();
    return items.map(toDto);
  },

  async create(ownerId: string, input: CreateFamilyMemberInput) {
    if ((await FamilyMemberModel.countDocuments({ ownerId }).exec()) >= MAX_FAMILY_MEMBERS) {
      throw AppError.badRequest(`You can add up to ${MAX_FAMILY_MEMBERS} family members`);
    }
    const created = await FamilyMemberModel.create({ ...input, ownerId });
    return toDto(created.toObject());
  },

  async update(ownerId: string, id: string, input: UpdateFamilyMemberInput) {
    await findOwn(ownerId, id);
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    for (const [key, value] of Object.entries(input)) {
      if (value === '') unset[key] = 1;
      else if (value !== undefined) set[key] = value;
    }
    const updated = await FamilyMemberModel.findOneAndUpdate(
      { _id: id, ownerId },
      { ...(Object.keys(set).length && { $set: set }), ...(Object.keys(unset).length && { $unset: unset }) },
      { new: true },
    )
      .lean<FamilyMember>()
      .exec();
    return toDto(updated!);
  },

  /** Past visits keep the name they were booked under (it's copied onto them). */
  async remove(ownerId: string, id: string) {
    await findOwn(ownerId, id);
    await FamilyMemberModel.deleteOne({ _id: id, ownerId }).exec();
  },

  /** For booking: the member, checked to belong to the patient, as copied onto the visit / order. */
  async forPerson(ownerId: string, memberId: string): Promise<ForPerson> {
    const m = await findOwn(ownerId, memberId);
    return { memberId: m._id as Types.ObjectId, name: m.name, relation: m.relation };
  },

  /** When an account is deleted. */
  removeAllFor: (ownerId: string) => FamilyMemberModel.deleteMany({ ownerId }).exec(),
};
