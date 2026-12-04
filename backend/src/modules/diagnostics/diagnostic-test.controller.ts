import type { Request, Response } from 'express';

import { isAdminRequest, visibleActiveFilter } from '../../core/auth/access.js';
import { sendSuccess } from '../../core/http/response.js';
import type { IdParams } from '../../core/http/schemas.js';
import { diagnosticTestService } from './diagnostic-test.service.js';
import type {
  CreateDiagnosticTestInput,
  ListDiagnosticTestsQuery,
  UpdateDiagnosticTestInput,
} from './diagnostic-test.validators.js';

export const diagnosticTestController = {
  async list(req: Request, res: Response) {
    const query = req.query as unknown as ListDiagnosticTestsQuery;
    const { items, meta } = await diagnosticTestService.list({
      ...query,
      isActive: visibleActiveFilter(req, query.isActive),
    });
    sendSuccess(res, items, { meta });
  },
  async categories(req: Request, res: Response) {
    sendSuccess(res, await diagnosticTestService.categories(!isAdminRequest(req)));
  },
  async getById(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await diagnosticTestService.getById(id, { activeOnly: !isAdminRequest(req) }));
  },
  async create(req: Request, res: Response) {
    sendSuccess(res, await diagnosticTestService.create(req.body as CreateDiagnosticTestInput), {
      status: 201,
    });
  },
  async update(req: Request, res: Response) {
    const { id } = req.params as IdParams;
    sendSuccess(res, await diagnosticTestService.update(id, req.body as UpdateDiagnosticTestInput));
  },
};
