import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { emailSchema, personNameSchema, phoneSchema } from '../../core/http/schemas.js';
import { CONVERSATION_SOURCES, CONVERSATION_STATUSES, INQUIRY_TOPICS, SENDERS } from './support.model.js';

export const ConversationSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string().optional(),
  email: z.string().optional(),
  /** Started by a signed-in patient (not a website guest). */
  isPatient: z.boolean(),
  /** Started from the chat widget or the Contact page form. */
  source: z.enum(CONVERSATION_SOURCES),
  /** What a Contact page enquiry is about: appointment, lab test, membership or general. */
  topic: z.enum(INQUIRY_TOPICS).optional(),
  status: z.enum(CONVERSATION_STATUSES),
  lastMessage: z.string(),
  lastSender: z.enum(SENDERS),
  lastMessageAt: z.string(),
  unreadForSupport: z.number().int(),
  unreadForVisitor: z.number().int(),
  createdAt: z.string(),
});
export type ConversationDto = z.infer<typeof ConversationSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  sender: z.enum(SENDERS),
  authorName: z.string().optional(),
  body: z.string(),
  createdAt: z.string(),
});
export type MessageDto = z.infer<typeof MessageSchema>;

export const StartChatResultSchema = z.object({
  conversation: ConversationSchema,
  messages: z.array(MessageSchema),
  /** Guests only, returned once: send it as the X-Chat-Token header from then on. */
  token: z.string().optional(),
});

const messageBody = z.string().trim().min(1, 'Type a message').max(2000);

/**
 * Signed-in patients only send `message`; guests also give a name and phone. `source` is
 * `contact_form` for the Contact page form, which is accepted even while live chat is off; its
 * `topic` says what the enquiry is about (ignored for chat).
 */
export const startChatSchema = z.object({
  name: personNameSchema.optional(),
  phone: phoneSchema.optional(),
  email: emailSchema.optional(),
  message: messageBody,
  source: z.enum(CONVERSATION_SOURCES).optional(),
  topic: z.enum(INQUIRY_TOPICS).optional(),
});
export type StartChatInput = z.infer<typeof startChatSchema>;

export const sendMessageSchema = z.object({ body: messageBody });
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const messagesQuerySchema = z.object({
  /** Only messages after this instant (for polling). */
  after: z.iso.datetime().optional(),
});
export type MessagesQuery = z.infer<typeof messagesQuerySchema>;

export const listConversationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(CONVERSATION_STATUSES).optional(),
  topic: z.enum(INQUIRY_TOPICS).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});
export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;

export const updateConversationSchema = z.object({ status: z.enum(CONVERSATION_STATUSES) });
export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;

export const UnreadSchema = z.object({
  /** Conversations waiting for a staff reply. */
  conversations: z.number().int(),
  /** Visitor messages staff haven't read yet, across those conversations. */
  messages: z.number().int(),
});
