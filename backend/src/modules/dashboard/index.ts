import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import { AdminOverviewSchema, overviewQuerySchema } from './dashboard.validators.js';

export { dashboardRouter } from './dashboard.routes.js';

export function registerDashboardDocs() {
  registry.registerPath({
    method: 'get',
    path: '/dashboard/overview',
    tags: ['Dashboard'],
    summary: "Today's hospital overview (admin), optionally for one branch",
    security: [{ [bearerAuth.name]: [] }],
    request: { query: overviewQuerySchema },
    responses: {
      200: successResponse(registry.register('AdminOverview', AdminOverviewSchema)),
      403: errorResponses[403],
    },
  });
}
