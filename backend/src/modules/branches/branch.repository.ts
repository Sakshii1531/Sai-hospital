import { crudRepository } from '../../infra/crud-repository.js';
import { BranchModel } from './branch.model.js';

export const branchRepository = {
  ...crudRepository(BranchModel, { sort: { name: 1 } }),
};
