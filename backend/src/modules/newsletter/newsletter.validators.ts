import { z } from 'zod';

import { paginationQuerySchema } from '../../core/http/pagination.js';
import { emailSchema, searchQuerySchema } from '../../core/http/schemas.js';

export const SubscriberSchema = z.object({ id: z.string(), email: z.string(), createdAt: z.string() });
export type SubscriberDto = z.infer<typeof SubscriberSchema>;

export const subscribeSchema = z.object({ email: emailSchema });
export type SubscribeInput = z.infer<typeof subscribeSchema>;

/** The same answer whether or not the address was already on the list, so it reveals nothing. */
export const SubscribeResultSchema = z.object({ subscribed: z.literal(true) });

export const listSubscribersQuerySchema = paginationQuerySchema.extend({ search: searchQuerySchema });
export type ListSubscribersQuery = z.infer<typeof listSubscribersQuerySchema>;
