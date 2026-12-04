import { registerCrudDocs, registry } from '../../core/openapi/registry.js';
import {
  BranchSchema,
  createBranchSchema,
  listBranchesQuerySchema,
  updateBranchSchema,
} from './branch.validators.js';

export function registerBranchDocs() {
  registerCrudDocs({
    tag: 'Branches',
    path: '/branches',
    entity: registry.register('Branch', BranchSchema),
    create: registry.register('CreateBranchRequest', createBranchSchema),
    update: registry.register('UpdateBranchRequest', updateBranchSchema),
    listQuery: listBranchesQuerySchema,
  });
}
