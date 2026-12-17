import { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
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

const isPatients = (r: Pick<Review, 'source'>) => r.source === 'patient';

/**
 * A review for the website (`details` false): what is shown. For staff who manage content: also
 * who wrote it, about which booking, doctor and branch, and whether it waits for them.
 */
const toReviewDto = (r: Review, details = false): ReviewDto => ({
  id: r._id.toString(),
  name: r.name,
  ...(r.topic && { topic: r.topic }),
  rating: r.rating,
  ...(r.text && { text: r.text }),
  order: r.order,
  isActive: r.isActive,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  ...(details && {
    source: r.source ?? 'admin',
    pending: r.pending ?? false,
    // Staff typed theirs in with the patient's consent.
    showOnWebsite: isPatients(r) ? (r.showOnWebsite ?? false) : true,
    ...(r.patientId && { patient: { id: r.patientId.toString(), name: r.name } }),
    ...(r.booking && {
      booking: {
        kind: r.booking.kind,
        id: r.booking.id.toString(),
        ref: r.booking.ref,
        completedAt: r.booking.completedAt.toISOString(),
      },
    }),
    ...(r.service && { service: r.service }),
    ...(r.doctorId && { doctor: { id: r.doctorId.toString(), name: r.doctorName ?? '' } }),
    ...(r.branchId && { branch: { id: r.branchId.toString(), name: r.branchName ?? '' } }),
    ...(r.departmentName && { department: r.departmentName }),
    ...(r.tests && { tests: r.tests }),
    ...(r.moderatedAt && { moderatedAt: r.moderatedAt.toISOString() }),
  }),
});

/** An empty topic means "no topic": store it as missing, not as "". */
function withTopic<T extends { topic?: string }>(input: T) {
  if (input.topic !== '') return { set: input, unset: {} };
  const rest: Omit<T, 'topic'> & { topic?: string } = { ...input };
  delete rest.topic;
  return { set: rest, unset: { topic: 1 as const } };
}

/** The next free place at the end of the website's list. */
async function nextOrder() {
  const last = await ReviewModel.findOne({ isActive: true })
    .sort({ order: -1 })
    .select('order')
    .lean<Pick<Review, 'order'>>()
    .exec();
  return (last?.order ?? -1) + 1;
}

export const reviewService = {
  /**
   * The website (`details` false): shown reviews in display order. Staff: any, filtered;
   * patients' reviews newest first, so new ones are on top.
   */
  async list(
    { page, limit, search, isActive, source, pending, service, rating, doctorId, branchId }: ListReviewsQuery,
    { details = false } = {},
  ) {
    const filter: Record<string, unknown> = {
      ...searchFilter(search, ['name', 'topic', 'text', 'doctorName', 'branchName', 'booking.ref']),
      ...(isActive !== undefined && { isActive }),
      // Reviews from before patients could write them have no source: staff typed them in.
      ...(source === 'patient' && { source: 'patient' }),
      ...(source === 'admin' && { source: { $ne: 'patient' } }),
      ...(pending !== undefined && (pending ? { pending: true } : { pending: { $ne: true } })),
      ...(service && { service }),
      ...(rating && { rating }),
      ...(doctorId && { doctorId: new Types.ObjectId(doctorId) }),
      ...(branchId && { branchId: new Types.ObjectId(branchId) }),
    };
    const sort: Record<string, 1 | -1> =
      source === 'patient' ? { createdAt: -1 } : { isActive: -1, order: 1, createdAt: 1 };
    const [items, total] = await Promise.all([
      ReviewModel.find(filter).sort(sort).skip(toSkip({ page, limit })).limit(limit).lean<Review[]>().exec(),
      ReviewModel.countDocuments(filter).exec(),
    ]);
    return {
      items: items.map((r) => toReviewDto(r, details)),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  async getById(id: string, { activeOnly = false, details = false } = {}) {
    const review = await repository.findById(id);
    if (!review || (activeOnly && !review.isActive)) throw AppError.notFound('Review not found');
    return toReviewDto(review, details);
  },

  /** Staff adding a review (with consent): it goes to the end of the website's list. */
  async create(input: CreateReviewInput) {
    const { set } = withTopic(input);
    return toReviewDto(await repository.create({ ...set, source: 'admin', order: await nextOrder() }), true);
  },

  /**
   * Staff's own reviews: any change. Patients' reviews keep their words and stars: staff publish
   * them (only with the patient's consent, and a comment to show) or hide them.
   */
  async update(id: string, input: UpdateReviewInput) {
    const current = await repository.findById(id);
    if (!current) throw AppError.notFound('Review not found');

    if (isPatients(current)) {
      const { isActive, ...rest } = input;
      if (Object.keys(rest).length > 0 || isActive === undefined)
        throw AppError.badRequest("A patient's review can't be edited: publish it, hide it or delete it");
      if (isActive && !current.showOnWebsite)
        throw AppError.badRequest('The patient asked for this review not to be shown on the website');
      if (isActive && !current.text)
        throw AppError.badRequest("A rating without a comment can't be shown on the website");
      const review = await ReviewModel.findByIdAndUpdate(
        id,
        {
          $set: {
            isActive,
            pending: false,
            moderatedAt: new Date(),
            ...(isActive && !current.isActive && { order: await nextOrder() }),
          },
        },
        { new: true },
      )
        .lean<Review>()
        .exec();
      if (!review) throw AppError.notFound('Review not found');
      return toReviewDto(review, true);
    }

    const { set, unset } = withTopic(input);
    const review = await ReviewModel.findByIdAndUpdate(
      id,
      {
        $set: { ...set, ...(input.isActive && !current.isActive && { order: await nextOrder() }) },
        ...(Object.keys(unset).length && { $unset: unset }),
      },
      { new: true, runValidators: true },
    )
      .lean<Review>()
      .exec();
    if (!review) throw AppError.notFound('Review not found');
    return toReviewDto(review, true);
  },

  async remove(id: string) {
    const review = await ReviewModel.findByIdAndDelete(id).lean<Review>().exec();
    if (!review) throw AppError.notFound('Review not found');
  },

  /** Puts the website's reviews in the given order. The list must name every shown review once. */
  async reorder({ ids }: ReorderReviewsInput) {
    const shown = await ReviewModel.countDocuments({ isActive: true }).exec();
    const found = await ReviewModel.countDocuments({ _id: { $in: ids }, isActive: true }).exec();
    if (found !== ids.length || shown !== ids.length) {
      throw AppError.conflict('The review list has changed. Reload the page and try again.');
    }
    await ReviewModel.bulkWrite(
      ids.map((id, order) => ({
        updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { $set: { order } } },
      })),
    );
    const items = await ReviewModel.find({ isActive: true }).sort({ order: 1 }).lean<Review[]>().exec();
    return items.map((r) => toReviewDto(r, true));
  },
};
