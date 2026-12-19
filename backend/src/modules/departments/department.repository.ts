import { crudRepository } from '../../infra/crud-repository.js';
import { DepartmentModel } from './department.model.js';

export const departmentRepository = {
  ...crudRepository(DepartmentModel, { sort: { name: 1 } }),

  idsWhere(filter: Record<string, unknown>) {
    return DepartmentModel.distinct('_id', filter).exec();
  },
};
