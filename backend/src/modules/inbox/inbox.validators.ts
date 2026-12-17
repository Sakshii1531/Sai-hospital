import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { isPushService } from '../../infra/push.js';
import { CHANNELS, DELIVERY_STATUSES } from './inbox.model.js';

export const InboxMessageSchema = z.object({
  id: z.string(),
  event: z.string(),
  title: z.string(),
  body: z.string(),
  link: z.string().optional(),
  read: z.boolean(),
  deliveries: z.array(
    z.object({
      channel: z.enum(CHANNELS),
      status: z.enum(DELIVERY_STATUSES),
      error: z.string().optional(),
      attempts: z.number().int(),
      at: z.string(),
    }),
  ),
  createdAt: z.string(),
});
export type InboxMessageDto = z.infer<typeof InboxMessageSchema>;

/** Admin view of a message: whom it went to. */
export const InboxDeliverySchema = InboxMessageSchema.extend({
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
});
export type InboxDeliveryDto = z.infer<typeof InboxDeliverySchema>;

export const myInboxQuerySchema = paginationQuerySchema.extend({ unread: z.stringbool().optional() });
export type MyInboxQuery = z.infer<typeof myInboxQuerySchema>;

export const deliveriesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(DELIVERY_STATUSES).optional(),
  /** Only this outside channel (in-app copies are the messages themselves, so never listed). */
  channel: z.enum(CHANNELS).exclude(['in_app']).optional(),
  /** What the message was about: the start of its event, e.g. "appointment" or "lab_order". */
  topic: z
    .string()
    .regex(/^[a-z_]+$/, 'A topic is lowercase letters and underscores')
    .max(40)
    .optional(),
});
export type DeliveriesQuery = z.infer<typeof deliveriesQuerySchema>;

/** The key a browser subscribes with; null while the hospital has none, so nothing is offered. */
export const PushConfigSchema = z.object({ publicKey: z.string().nullable() });
export type PushConfigDto = z.infer<typeof PushConfigSchema>;

const endpointSchema = z.string().max(1000).refine(isPushService, 'Not a known push service');
/** What the browser's `PushSubscription.toJSON()` gives. */
export const subscribePushSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
export type SubscribePushInput = z.infer<typeof subscribePushSchema>;

export const unsubscribePushSchema = z.object({ endpoint: endpointSchema });
export type UnsubscribePushInput = z.infer<typeof unsubscribePushSchema>;

export const UnreadCountSchema = z.object({ unread: z.number().int() });
