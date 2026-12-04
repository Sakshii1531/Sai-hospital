import { crudRepository } from '../../infra/crud-repository.js';
import { DepartmentModel } from './department.model.js';

export const departmentRepository = {
  ...crudRepository(DepartmentModel, { sort: { name: 1 } }),
};
