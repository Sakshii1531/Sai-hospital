import { Schema, model, type Types } from 'mongoose';

export const CONVERSATION_STATUSES = ['open', 'closed'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];
export const SENDERS = ['visitor', 'support'] as const;
export type Sender = (typeof SENDERS)[number];
/** Where the conversation started: the chat widget or the Contact page form. */
export const CONVERSATION_SOURCES = ['chat', 'contact_form'] as const;
export type ConversationSource = (typeof CONVERSATION_SOURCES)[number];
/** What a Contact page enquiry is about, so the right desk can pick it up. */
export const INQUIRY_TOPICS = ['appointment', 'lab_test', 'membership', 'general'] as const;
export type InquiryTopic = (typeof INQUIRY_TOPICS)[number];

/**
 * A support chat. Started by a signed-in patient (patientId) or a website guest, who gets a
 * random token at the start; only its SHA-256 hash is stored.
 */
export interface SupportConversation {
  _id: Types.ObjectId;
  patientId?: Types.ObjectId;
  name: string;
  phone?: string;
  email?: string;
  tokenHash?: string;
  source: ConversationSource;
  /** Contact page enquiries only. */
  topic?: InquiryTopic;
  status: ConversationStatus;
  lastMessage: string;
  lastSender: Sender;
  lastMessageAt: Date;
  unreadForSupport: number;
  unreadForVisitor: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SupportMessage {
  _id: Types.ObjectId;
  conversationId: Types.ObjectId;
  sender: Sender;
  /** The staff member who replied. */
  authorId?: Types.ObjectId;
  authorName?: string;
  body: string;
  createdAt: Date;
}

const conversationSchema = new Schema<SupportConversation>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    tokenHash: { type: String, select: false },
    source: { type: String, enum: CONVERSATION_SOURCES, default: 'chat' },
    topic: { type: String, enum: INQUIRY_TOPICS },
    status: { type: String, enum: CONVERSATION_STATUSES, default: 'open' },
    lastMessage: { type: String, default: '' },
    lastSender: { type: String, enum: SENDERS, default: 'visitor' },
    lastMessageAt: { type: Date, default: () => new Date() },
    unreadForSupport: { type: Number, default: 0, min: 0 },
    unreadForVisitor: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);
conversationSchema.index({ status: 1, lastMessageAt: -1 });

const messageSchema = new Schema<SupportMessage>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'SupportConversation', required: true },
    sender: { type: String, enum: SENDERS, required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User' },
    authorName: { type: String, trim: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
messageSchema.index({ conversationId: 1, createdAt: 1 });

export const SupportConversationModel = model<SupportConversation>('SupportConversation', conversationSchema);
export const SupportMessageModel = model<SupportMessage>('SupportMessage', messageSchema);
