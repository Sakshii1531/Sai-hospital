import { bearerAuth, errorResponses, registry, successResponse } from '../../core/openapi/registry.js';
import { exportParamsSchema, reportQuerySchema, ReportSummarySchema } from './reports.validators.js';

export function registerReportsDocs() {
  const Summary = registry.register('ReportSummary', ReportSummarySchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Reports'];

  registry.registerPath({
    method: 'get',
    path: '/reports/summary',
    tags,
    summary: 'Revenue, visits, lab and patient figures for a date range, default the last 30 days (admin)',
    security,
    request: { query: reportQuerySchema },
    responses: { 200: successResponse(Summary), 422: errorResponses[422] },
  });
  registry.registerPath({
    method: 'get',
    path: '/reports/export/{dataset}.csv',
    tags,
    summary:
      'Appointments, payments, lab orders, membership sales or new patients in a date range, as CSV (admin)',
    security,
    request: { params: exportParamsSchema, query: reportQuerySchema },
    responses: {
      200: {
        description: 'The rows as a CSV file (UTF-8 with BOM)',
        content: { 'text/csv': { schema: { type: 'string' } } },
      },
      400: errorResponses[400],
      422: errorResponses[422],
    },
  });
}
