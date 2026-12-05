import type { z } from 'zod';

import { idParamsSchema } from '../../core/http/schemas.js';
import {
  bearerAuth,
  errorResponses,
  paginatedResponse,
  registry,
  successResponse,
} from '../../core/openapi/registry.js';
import {
  ConversationSchema,
  listConversationsQuerySchema,
  MessageSchema,
  messagesQuerySchema,
  sendMessageSchema,
  startChatSchema,
  StartChatResultSchema,
  UnreadSchema,
  updateConversationSchema,
} from './support.validators.js';

export function registerSupportDocs() {
  const Conversation = registry.register('SupportConversation', ConversationSchema);
  const Message = registry.register('SupportMessage', MessageSchema);
  const tags = ['Support chat'];
  const security = [{ [bearerAuth.name]: [] }];
  const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });
  const visitorNote =
    'Signed-in patients use their token; website guests send the X-Chat-Token header they got when starting the chat.';

  registry.registerPath({
    method: 'post',
    path: '/support/conversations',
    tags,
    summary: 'Start a chat (or continue a patient’s open one) with a first message',
    description:
      'Guests must give a name and phone and receive a token once. Signed-in patients send only the message.',
    request: { body: json(registry.register('StartChatRequest', startChatSchema)) },
    responses: {
      201: successResponse(registry.register('StartChatResult', StartChatResultSchema)),
      400: errorResponses[400],
      403: errorResponses[403],
      429: errorResponses[429],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/support/conversations/mine',
    tags,
    summary: "The signed-in patient's latest conversation (or null)",
    security,
    responses: { 200: successResponse(Conversation.nullable()) },
  });
  registry.registerPath({
    method: 'get',
    path: '/support/conversations/{id}',
    tags,
    summary: 'A conversation',
    description: visitorNote,
    request: { params: idParamsSchema },
    responses: { 200: successResponse(Conversation), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/support/conversations/{id}/messages',
    tags,
    summary: "A conversation's messages, oldest first; marks them read for the requester",
    description: `${visitorNote} Pass ?after= to fetch only new messages when polling.`,
    request: { params: idParamsSchema, query: messagesQuerySchema },
    responses: { 200: successResponse(Message.array()), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'post',
    path: '/support/conversations/{id}/messages',
    tags,
    summary: 'Send a message (visitor or staff)',
    description: visitorNote,
    request: {
      params: idParamsSchema,
      body: json(registry.register('SendMessageRequest', sendMessageSchema)),
    },
    responses: {
      201: successResponse(Message),
      403: errorResponses[403],
      404: errorResponses[404],
      429: errorResponses[429],
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/support/conversations',
    tags,
    summary: 'All conversations, those waiting for a reply first (admin)',
    security,
    request: { query: listConversationsQuerySchema },
    responses: { 200: paginatedResponse(Conversation), 403: errorResponses[403] },
  });
  registry.registerPath({
    method: 'patch',
    path: '/support/conversations/{id}',
    tags,
    summary: 'Close or reopen a conversation (admin)',
    security,
    request: {
      params: idParamsSchema,
      body: json(registry.register('UpdateConversationRequest', updateConversationSchema)),
    },
    responses: { 200: successResponse(Conversation), 404: errorResponses[404] },
  });
  registry.registerPath({
    method: 'get',
    path: '/support/unread',
    tags,
    summary: 'How many conversations are waiting for a staff reply (admin)',
    security,
    responses: { 200: successResponse(registry.register('SupportUnread', UnreadSchema)) },
  });
}
