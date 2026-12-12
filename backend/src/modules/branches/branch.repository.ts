import type { Types } from 'mongoose';

import { crudRepository } from '../../infra/crud-repository.js';
import { BranchModel } from './branch.model.js';

export const branchRepository = {
  ...crudRepository(BranchModel, { sort: { name: 1 } }),

  /** Only one branch is the primary one. */
  async clearOtherPrimaries(id: Types.ObjectId) {
    await BranchModel.updateMany({ _id: { $ne: id }, isPrimary: true }, { isPrimary: false }).exec();
  },
};
