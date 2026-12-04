import type { Model, PopulateOptions, SortOrder } from 'mongoose';

import { toSkip, type PaginationQuery } from '../core/http/pagination.js';

type Filter = Record<string, unknown>;

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Case-insensitive "contains" across fields, for `?search=`. */
export const searchFilter = (search: string | undefined, fields: string[]): Filter => {
  if (!search) return {};
  const pattern = new RegExp(escapeRegex(search), 'i');
  return { $or: fields.map((field) => ({ [field]: pattern })) };
};

/** Drops undefined values so optional query params don't become `field: undefined` filters. */
export const compactFilter = (filter: Filter): Filter =>
  Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== undefined));

/**
 * The data-access methods every catalogue-style module needs (branches, doctors,
 * tests, plans...). Modules spread it and add their own queries next to it.
 * Returns plain objects (`lean`), never Mongoose documents.
 */
export function crudRepository<T>(
  model: Model<T>,
  options: { populate?: PopulateOptions[]; sort?: Record<string, SortOrder> } = {},
) {
  const populate = options.populate ?? [];
  const sort = options.sort ?? { createdAt: -1 };

  return {
    findById(id: string) {
      return model.findById(id).populate(populate).lean<T>().exec();
    },

    findOne(filter: Filter) {
      return model.findOne(filter).populate(populate).lean<T>().exec();
    },

    async exists(filter: Filter) {
      return (await model.exists(filter)) !== null;
    },

    async list(filter: Filter, pagination: PaginationQuery, sortOverride?: Record<string, SortOrder>) {
      const query = compactFilter(filter);
      const [items, total] = await Promise.all([
        model
          .find(query)
          .populate(populate)
          .sort(sortOverride ?? sort)
          .skip(toSkip(pagination))
          .limit(pagination.limit)
          .lean<T[]>()
          .exec(),
        model.countDocuments(query).exec(),
      ]);
      return { items, total };
    },

    async create(data: Partial<T>) {
      const doc = await model.create(data);
      return (await model.findById(doc._id).populate(populate).lean<T>().exec())!;
    },

    updateById(id: string, data: Partial<T>) {
      return model
        .findByIdAndUpdate(id, data, { new: true, runValidators: true })
        .populate(populate)
        .lean<T>()
        .exec();
    },
  };
}
