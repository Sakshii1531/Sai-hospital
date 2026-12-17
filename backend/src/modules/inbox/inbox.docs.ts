import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  deliveriesQuerySchema,
  InboxDeliverySchema,
  InboxMessageSchema,
  myInboxQuerySchema,
  PushConfigSchema,
  subscribePushSchema,
  unsubscribePushSchema,
  UnreadCountSchema,
} from './inbox.validators.js';

export function registerInboxDocs() {
  const Message = registry.register('InboxMessage', InboxMessageSchema);
  const Delivery = registry.register('InboxDelivery', InboxDeliverySchema);
  const UnreadCount = registry.register('InboxUnreadCount', UnreadCountSchema);
  const security = [{ [bearerAuth.name]: [] }];
  const tags = ['Inbox'];

  registry.registerPath({
    method: 'get',
    path: '/inbox',
    tags,
    summary: "The signed-in user's notifications, newest first",
    security,
    request: { query: myInboxQuerySchema },
    responses: { 200: paginatedResponse(Message), 401: errorResponses[401] },
  });
  registry.registerPath({
    method: 'get',
    path: '/inbox/unread-count',
    tags,
    summary: 'How many notifications are unread',
    security,
    responses: { 200: successResponse(UnreadCount) },
  });
  registry.registerPath({
    method: 'post',
    path: '/inbox/read-all',
    tags,
    summary: 'Mark every notification read',
    security,
    responses: { 200: successResponse(UnreadCount) },
  });
  registry.registerPath({
    method: 'post',
    path: '/inbox/{id}/read',
    tags,
    summary: 'Mark one notification read',
    security,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Message), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/inbox/push',
    tags,
    summary: 'The key a browser subscribes to notifications with (null when they are not set up)',
    security,
    responses: { 200: successResponse(registry.register('PushConfig', PushConfigSchema)) },
  });
  for (const [path, summary, name, schema] of [
    ['subscribe', 'Show notifications on this browser', 'SubscribePushRequest', subscribePushSchema],
    ['unsubscribe', 'Stop notifications on this browser', 'UnsubscribePushRequest', unsubscribePushSchema],
  ] as const) {
    registry.registerPath({
      method: 'post',
      path: `/inbox/push/${path}`,
      tags,
      summary,
      security,
      request: { body: { content: { 'application/json': { schema: registry.register(name, schema) } } } },
      responses: { 204: { description: 'Done' }, 400: errorResponses[400], 422: errorResponses[422] },
    });
  }
  registry.registerPath({
    method: 'get',
    path: '/inbox/deliveries',
    tags,
    summary: 'Notifications by delivery state, e.g. failed emails (admin)',
    security,
    request: { query: deliveriesQuerySchema },
    responses: { 200: paginatedResponse(Delivery), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'post',
    path: '/inbox/{id}/retry',
    tags,
    summary: 'Retry the failed channels of a notification (admin)',
    security,
    request: { params: idParamsSchema },
    responses: {
      200: successResponse(Message),
      400: errorResponses[400],
      403: errorResponses[403],
      404: errorResponses[404],
    },
  });
}
