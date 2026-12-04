import { registerCrudDocs, registry } from '../../core/openapi/registry.js';
import {
  createDepartmentSchema,
  DepartmentSchema,
  listDepartmentsQuerySchema,
  updateDepartmentSchema,
} from './department.validators.js';

export function registerDepartmentDocs() {
  registerCrudDocs({
    tag: 'Departments',
    path: '/departments',
    entity: registry.register('Department', DepartmentSchema),
    create: registry.register('CreateDepartmentRequest', createDepartmentSchema),
    update: registry.register('UpdateDepartmentRequest', updateDepartmentSchema),
    listQuery: listDepartmentsQuerySchema,
  });
}
