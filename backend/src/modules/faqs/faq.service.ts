import { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { crudRepository, searchFilter } from '../../infra/crud-repository.js';
import { FaqModel, type Faq } from './faq.model.js';
import type {
  CreateFaqInput,
  FaqDto,
  ListFaqsQuery,
  ReorderFaqsInput,
  UpdateFaqInput,
} from './faq.validators.js';

const repository = crudRepository(FaqModel, { sort: { order: 1, createdAt: 1 } });

const toFaqDto = (f: Faq): FaqDto => ({
  id: f._id.toString(),
  question: f.question,
  answer: f.answer,
  order: f.order,
  isActive: f.isActive,
  createdAt: f.createdAt.toISOString(),
  updatedAt: f.updatedAt.toISOString(),
});

export const faqService = {
  async list({ page, limit, search, isActive }: ListFaqsQuery) {
    const { items, total } = await repository.list(
      { ...searchFilter(search, ['question', 'answer']), isActive },
      { page, limit },
    );
    return { items: items.map(toFaqDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const faq = await repository.findById(id);
    if (!faq || (activeOnly && !faq.isActive)) throw AppError.notFound('FAQ not found');
    return toFaqDto(faq);
  },

  /** New questions go to the end of the list. */
  async create(input: CreateFaqInput) {
    const last = await FaqModel.findOne()
      .sort({ order: -1 })
      .select('order')
      .lean<Pick<Faq, 'order'>>()
      .exec();
    return toFaqDto(await repository.create({ ...input, order: (last?.order ?? -1) + 1 }));
  },

  async update(id: string, input: UpdateFaqInput) {
    const faq = await repository.updateById(id, input);
    if (!faq) throw AppError.notFound('FAQ not found');
    return toFaqDto(faq);
  },

  async remove(id: string) {
    const faq = await FaqModel.findByIdAndDelete(id).lean<Faq>().exec();
    if (!faq) throw AppError.notFound('FAQ not found');
  },

  /** Puts the FAQs in the given order. The list must name every FAQ exactly once. */
  async reorder({ ids }: ReorderFaqsInput) {
    const total = await FaqModel.countDocuments().exec();
    const found = await FaqModel.countDocuments({ _id: { $in: ids } }).exec();
    if (found !== ids.length || total !== ids.length) {
      throw AppError.conflict('The FAQ list has changed. Reload the page and try again.');
    }
    await FaqModel.bulkWrite(
      ids.map((id, order) => ({
        updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { $set: { order } } },
      })),
    );
    const items = await FaqModel.find().sort({ order: 1 }).lean<Faq[]>().exec();
    return items.map(toFaqDto);
  },
};
