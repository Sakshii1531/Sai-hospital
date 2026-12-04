import { crudRepository } from '../../infra/crud-repository.js';
import { DiagnosticTestModel } from './diagnostic-test.model.js';

export const diagnosticTestRepository = {
  ...crudRepository(DiagnosticTestModel, {
    sort: { category: 1, name: 1 },
    populate: [{ path: 'branchIds', select: 'name' }],
  }),

  async categories(activeOnly: boolean) {
    const values = await DiagnosticTestModel.distinct(
      'category',
      activeOnly ? { isActive: true } : {},
    ).exec();
    return (values as string[]).sort((a, b) => a.localeCompare(b));
  },
};
