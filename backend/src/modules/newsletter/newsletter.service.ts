import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { crudRepository, searchFilter } from '../../infra/crud-repository.js';
import { SubscriberModel, type Subscriber } from './newsletter.model.js';
import type { ListSubscribersQuery, SubscribeInput, SubscriberDto } from './newsletter.validators.js';

const repository = crudRepository(SubscriberModel);

const toDto = (s: Subscriber): SubscriberDto => ({
  id: s._id.toString(),
  email: s.email,
  createdAt: s.createdAt.toISOString(),
});

export const newsletterService = {
  /** Adds the address once; signing up again changes nothing. */
  async subscribe({ email }: SubscribeInput) {
    await SubscriberModel.updateOne({ email }, { $setOnInsert: { email } }, { upsert: true }).exec();
    return { subscribed: true as const };
  },

  async list({ page, limit, search }: ListSubscribersQuery) {
    const { items, total } = await repository.list(searchFilter(search, ['email']), { page, limit });
    return { items: items.map(toDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** Drops an address (e.g. when its account is deleted); nothing happens if it isn't there. */
  async removeEmail(email: string) {
    await SubscriberModel.deleteOne({ email: email.toLowerCase() }).exec();
  },

  async remove(id: string) {
    const removed = await SubscriberModel.findByIdAndDelete(id).lean<Subscriber>().exec();
    if (!removed) throw AppError.notFound('Subscriber not found');
  },
};
