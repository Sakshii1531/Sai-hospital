import { Router, type Request, type Response } from 'express';

import { authenticate, currentUser } from '../core/middleware/authenticate.js';
import { bearerAuth, errorResponses, registry } from '../core/openapi/registry.js';
import { live } from '../infra/live.js';

/**
 * GET /live: the signed-in user's live-update stream (Server-Sent Events). Events say which of
 * their data changed (`invalidate`, with query keys); the app then refetches it. See infra/live.ts.
 */
export const liveRouter = Router();
liveRouter.get('/', authenticate, (req: Request, res: Response) => {
  live.open(currentUser(req).id, res);
});

export function registerLiveDocs() {
  registry.registerPath({
    method: 'get',
    path: '/live',
    tags: ['Live updates'],
    summary:
      "Event stream (text/event-stream) of the signed-in user's changes: `invalidate` events with the query keys to refetch",
    security: [{ [bearerAuth.name]: [] }],
    responses: {
      200: {
        description: 'An open event stream',
        content: { 'text/event-stream': { schema: { type: 'string' } } },
      },
      401: errorResponses[401],
    },
  });
}
