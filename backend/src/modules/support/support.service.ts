import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { hasPermissions, isPanelUser } from '../../core/middleware/authenticate.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { searchFilter } from '../../infra/crud-repository.js';
import { settingsService } from '../settings/index.js';
import { userService } from '../users/index.js';
import {
  SupportConversationModel,
  SupportMessageModel,
  type Sender,
  type SupportConversation,
  type SupportMessage,
} from './support.model.js';
import type {
  ConversationDto,
  ListConversationsQuery,
  MessageDto,
  MessagesQuery,
  StartChatInput,
  UpdateConversationInput,
} from './support.validators.js';

const PREVIEW_LENGTH = 140;
const HISTORY_LIMIT = 200;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const toConversationDto = (c: SupportConversation): ConversationDto => ({
  id: c._id.toString(),
  name: c.name,
  ...(c.phone && { phone: c.phone }),
  ...(c.email && { email: c.email }),
  isPatient: Boolean(c.patientId),
  source: c.source ?? 'chat',
  ...(c.topic && { topic: c.topic }),
  status: c.status,
  lastMessage: c.lastMessage,
  lastSender: c.lastSender,
  lastMessageAt: c.lastMessageAt.toISOString(),
  unreadForSupport: c.unreadForSupport,
  unreadForVisitor: c.unreadForVisitor,
  createdAt: c.createdAt.toISOString(),
});

const toMessageDto = (m: SupportMessage): MessageDto => ({
  id: m._id.toString(),
  sender: m.sender,
  ...(m.authorName && { authorName: m.authorName }),
  body: m.body,
  createdAt: m.createdAt.toISOString(),
});

/** Who is asking about a conversation. */
export interface ChatRequester {
  user?: AuthUser;
  /** A website guest's X-Chat-Token. */
  token?: string;
}

/**
 * Which side the requester is on in this conversation, or 404. Staff see every conversation;
 * a patient sees their own; a guest needs the token issued when they started it. A conversation
 * the requester may not open answers exactly like one that doesn't exist.
 */
async function sideOf(id: string, { user, token }: ChatRequester) {
  if (!Types.ObjectId.isValid(id)) throw AppError.notFound('Conversation not found');
  const conversation = await SupportConversationModel.findById(id)
    .select('+tokenHash')
    .lean<SupportConversation>()
    .exec();
  if (!conversation) throw AppError.notFound('Conversation not found');
  // Staff answer as support, if their role covers the support chat; to anyone else it doesn't exist.
  if (user && isPanelUser(user)) {
    if (hasPermissions(user, ['support.manage'])) return { conversation, side: 'support' as Sender };
    throw AppError.notFound('Conversation not found');
  }
  if (user && conversation.patientId?.toString() === user.id)
    return { conversation, side: 'visitor' as Sender };
  if (token && conversation.tokenHash) {
    const given = Buffer.from(hashToken(token), 'hex');
    const stored = Buffer.from(conversation.tokenHash, 'hex');
    if (given.length === stored.length && timingSafeEqual(given, stored))
      return { conversation, side: 'visitor' as Sender };
  }
  throw AppError.notFound('Conversation not found');
}

async function addMessage(
  conversation: SupportConversation,
  side: Sender,
  body: string,
  author?: AuthUser & { name?: string },
) {
  const message = await SupportMessageModel.create({
    conversationId: conversation._id,
    sender: side,
    body,
    ...(author && side === 'support' && { authorId: new Types.ObjectId(author.id), authorName: author.name }),
  });
  const fromVisitor = side === 'visitor';
  await SupportConversationModel.updateOne(
    { _id: conversation._id },
    {
      lastMessage: body.slice(0, PREVIEW_LENGTH),
      lastSender: side,
      lastMessageAt: message.createdAt,
      // A visitor writing again reopens a closed chat.
      ...(fromVisitor && { status: 'open' }),
      $inc: fromVisitor ? { unreadForSupport: 1 } : { unreadForVisitor: 1 },
      // Replying means support has read the thread, and vice versa.
      ...(fromVisitor ? { unreadForVisitor: 0 } : { unreadForSupport: 0 }),
    },
  ).exec();
  return toMessageDto(message.toObject());
}

const reload = async (id: Types.ObjectId) =>
  toConversationDto((await SupportConversationModel.findById(id).lean<SupportConversation>().exec())!);

async function history(conversationId: Types.ObjectId, after?: string) {
  const items = await SupportMessageModel.find({
    conversationId,
    ...(after && { createdAt: { $gt: new Date(after) } }),
  })
    .sort({ createdAt: -1 })
    .limit(HISTORY_LIMIT)
    .lean<SupportMessage[]>()
    .exec();
  return items.reverse().map(toMessageDto);
}

export const supportService = {
  /**
   * A visitor writes to support: a chat reuses a patient's open chat, otherwise starts one. A
   * Contact page enquiry always starts its own conversation and works while live chat is off.
   */
  async start(input: StartChatInput, user?: AuthUser) {
    const fromForm = input.source === 'contact_form';
    const topic = fromForm && input.topic ? { topic: input.topic } : {};
    if (!fromForm && !(await settingsService.isChatEnabled())) {
      throw AppError.forbidden('Chat is offline right now. Please call us instead.');
    }
    if (user && isPanelUser(user)) throw AppError.forbidden('Staff reply from the admin console');

    if (user) {
      const profile = await userService.getById(user.id);
      const existing = fromForm
        ? null
        : await SupportConversationModel.findOne({ patientId: user.id, status: 'open' })
            .sort({ lastMessageAt: -1 })
            .lean<SupportConversation>()
            .exec();
      const conversation =
        existing ??
        (
          await SupportConversationModel.create({
            patientId: new Types.ObjectId(user.id),
            name: profile.name,
            phone: profile.phone,
            email: profile.email,
            source: input.source,
            ...topic,
          })
        ).toObject();
      await addMessage(conversation, 'visitor', input.message);
      return { conversation: await reload(conversation._id), messages: await history(conversation._id) };
    }

    if (!input.name || !input.phone) {
      const details = [
        ...(!input.name ? [{ path: 'name', message: 'Enter your name' }] : []),
        ...(!input.phone ? [{ path: 'phone', message: 'Enter your phone number' }] : []),
      ];
      throw AppError.badRequest('Tell us your name and phone number so we can help you', details);
    }
    const token = randomBytes(32).toString('base64url');
    const conversation = (
      await SupportConversationModel.create({
        name: input.name,
        phone: input.phone,
        ...(input.email && { email: input.email }),
        tokenHash: hashToken(token),
        source: input.source,
        ...topic,
      })
    ).toObject();
    await addMessage(conversation, 'visitor', input.message);
    return { conversation: await reload(conversation._id), messages: await history(conversation._id), token };
  },

  /** A signed-in patient's most recent conversation, if any. */
  async mine(user: AuthUser) {
    const c = await SupportConversationModel.findOne({ patientId: user.id })
      .sort({ lastMessageAt: -1 })
      .lean<SupportConversation>()
      .exec();
    return c ? toConversationDto(c) : null;
  },

  async get(id: string, requester: ChatRequester) {
    const { conversation } = await sideOf(id, requester);
    return toConversationDto(conversation);
  },

  /** The thread (or only what is new since `after`). Reading clears the reader's unread count. */
  async messages(id: string, { after }: MessagesQuery, requester: ChatRequester) {
    const { conversation, side } = await sideOf(id, requester);
    const unreadField = side === 'support' ? 'unreadForSupport' : 'unreadForVisitor';
    if (conversation[unreadField] > 0) {
      await SupportConversationModel.updateOne({ _id: conversation._id }, { [unreadField]: 0 }).exec();
    }
    return history(conversation._id, after);
  },

  async send(id: string, body: string, requester: ChatRequester) {
    const { conversation, side } = await sideOf(id, requester);
    if (side === 'visitor' && !(await settingsService.isChatEnabled())) {
      throw AppError.forbidden('Chat is offline right now. Please call us instead.');
    }
    const author =
      side === 'support' && requester.user
        ? { ...requester.user, name: (await userService.getById(requester.user.id)).name }
        : undefined;
    return addMessage(conversation, side, body, author);
  },

  async list({ page, limit, status, topic, search }: ListConversationsQuery) {
    const filter = {
      ...(status && { status }),
      ...(topic && { topic }),
      ...searchFilter(search, ['name', 'phone', 'email']),
    };
    const [items, total] = await Promise.all([
      SupportConversationModel.find(filter)
        .sort({ unreadForSupport: -1, lastMessageAt: -1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .lean<SupportConversation[]>()
        .exec(),
      SupportConversationModel.countDocuments(filter).exec(),
    ]);
    return { items: items.map(toConversationDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async update(id: string, { status }: UpdateConversationInput, requester: ChatRequester) {
    const { conversation } = await sideOf(id, requester);
    await SupportConversationModel.updateOne({ _id: conversation._id }, { status }).exec();
    return reload(conversation._id);
  },

  /** Account deleted: their conversations go, with the name, phone and email in them. */
  async removeAllFor(patientId: string) {
    const ids = await SupportConversationModel.distinct('_id', { patientId }).exec();
    await SupportMessageModel.deleteMany({ conversationId: { $in: ids } }).exec();
    await SupportConversationModel.deleteMany({ _id: { $in: ids } }).exec();
  },

  /** Conversations waiting for a staff reply. */
  async unread() {
    const [totals] = await SupportConversationModel.aggregate<{ conversations: number; messages: number }>([
      { $match: { unreadForSupport: { $gt: 0 } } },
      { $group: { _id: null, conversations: { $sum: 1 }, messages: { $sum: '$unreadForSupport' } } },
    ]).exec();
    return { conversations: totals?.conversations ?? 0, messages: totals?.messages ?? 0 };
  },
};
