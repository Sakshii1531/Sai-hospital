import { crudRepository } from '../../infra/crud-repository.js';
import { MembershipPlanModel } from './membership-plan.model.js';

export const membershipPlanRepository = {
  ...crudRepository(MembershipPlanModel, { sort: { price: 1 } }),
};
