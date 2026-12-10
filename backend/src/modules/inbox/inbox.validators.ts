import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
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
});
export type DeliveriesQuery = z.infer<typeof deliveriesQuerySchema>;

export const UnreadCountSchema = z.object({ unread: z.number().int() });
