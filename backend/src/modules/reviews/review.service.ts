import { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { crudRepository, searchFilter } from '../../infra/crud-repository.js';
import { ReviewModel, type Review } from './review.model.js';
import type {
  CreateReviewInput,
  ListReviewsQuery,
  ReorderReviewsInput,
  ReviewDto,
  UpdateReviewInput,
} from './review.validators.js';

const repository = crudRepository(ReviewModel, { sort: { order: 1, createdAt: 1 } });

const toReviewDto = (r: Review): ReviewDto => ({
  id: r._id.toString(),
  name: r.name,
  ...(r.topic && { topic: r.topic }),
  rating: r.rating,
  text: r.text,
  order: r.order,
  isActive: r.isActive,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

/** An empty topic means "no topic": store it as missing, not as "". */
function withTopic<T extends { topic?: string }>(input: T) {
  if (input.topic !== '') return { set: input, unset: {} };
  const rest: Omit<T, 'topic'> & { topic?: string } = { ...input };
  delete rest.topic;
  return { set: rest, unset: { topic: 1 as const } };
}

export const reviewService = {
  async list({ page, limit, search, isActive }: ListReviewsQuery) {
    const { items, total } = await repository.list(
      { ...searchFilter(search, ['name', 'topic', 'text']), isActive },
      { page, limit },
    );
    return { items: items.map(toReviewDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const review = await repository.findById(id);
    if (!review || (activeOnly && !review.isActive)) throw AppError.notFound('Review not found');
    return toReviewDto(review);
  },

  /** New reviews go to the end of the list. */
  async create(input: CreateReviewInput) {
    const last = await ReviewModel.findOne()
      .sort({ order: -1 })
      .select('order')
      .lean<Pick<Review, 'order'>>()
      .exec();
    const { set } = withTopic(input);
    return toReviewDto(await repository.create({ ...set, order: (last?.order ?? -1) + 1 }));
  },

  async update(id: string, input: UpdateReviewInput) {
    const { set, unset } = withTopic(input);
    const review = await ReviewModel.findByIdAndUpdate(
      id,
      { $set: set, ...(Object.keys(unset).length && { $unset: unset }) },
      { new: true, runValidators: true },
    )
      .lean<Review>()
      .exec();
    if (!review) throw AppError.notFound('Review not found');
    return toReviewDto(review);
  },

  async remove(id: string) {
    const review = await ReviewModel.findByIdAndDelete(id).lean<Review>().exec();
    if (!review) throw AppError.notFound('Review not found');
  },

  /** Puts the reviews in the given order. The list must name every review exactly once. */
  async reorder({ ids }: ReorderReviewsInput) {
    const total = await ReviewModel.countDocuments().exec();
    const found = await ReviewModel.countDocuments({ _id: { $in: ids } }).exec();
    if (found !== ids.length || total !== ids.length) {
      throw AppError.conflict('The review list has changed. Reload the page and try again.');
    }
    await ReviewModel.bulkWrite(
      ids.map((id, order) => ({
        updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { $set: { order } } },
      })),
    );
    const items = await ReviewModel.find().sort({ order: 1 }).lean<Review[]>().exec();
    return items.map(toReviewDto);
  },
};
