// Public API of the roles module. Other modules import from here only.
export { roleRouter } from './role.routes.js';
export { roleService } from './role.service.js';
export { registerRoleDocs } from './role.docs.js';
export { AccessSchema, type AccessDto } from './role.validators.js';
