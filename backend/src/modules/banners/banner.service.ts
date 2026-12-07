import { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { crudRepository } from '../../infra/crud-repository.js';
import { imageExtension, storage } from '../../infra/storage.js';
import { BannerModel, type Banner } from './banner.model.js';
import type {
  BannerDto,
  CreateBannerInput,
  ListBannersQuery,
  ReorderBannersInput,
  UpdateBannerInput,
} from './banner.validators.js';

const repository = crudRepository(BannerModel, { sort: { order: 1, createdAt: 1 } });

const toBannerDto = (b: Banner): BannerDto => ({
  id: b._id.toString(),
  imageUrl: b.image.url,
  ...(b.title && { title: b.title }),
  ...(b.subtitle && { subtitle: b.subtitle }),
  ...(b.link && { link: b.link }),
  order: b.order,
  isActive: b.isActive,
  createdAt: b.createdAt.toISOString(),
  updatedAt: b.updatedAt.toISOString(),
});

const TEXT_FIELDS = ['title', 'subtitle', 'link'] as const;

/** An empty text field means "none": stored as missing, not as "". */
function splitCleared<T extends Partial<Record<(typeof TEXT_FIELDS)[number], string>>>(input: T) {
  const set: Record<string, unknown> = { ...input };
  const unset: Record<string, 1> = {};
  for (const field of TEXT_FIELDS) {
    if (input[field] === '') {
      delete set[field];
      unset[field] = 1;
    }
  }
  return { set, unset };
}

/** Checks the upload is a real JPG/PNG/WebP and stores it as a public banner image. */
async function saveImage(file: { buffer: Buffer } | undefined) {
  if (!file) throw AppError.badRequest('Attach the banner image');
  const extension = imageExtension(file.buffer);
  if (!extension) throw AppError.badRequest('Upload a JPG, PNG or WebP image');
  return storage.savePublicImage(file.buffer, { folder: 'banners', extension, fit: 'banner' });
}

export const bannerService = {
  async list({ page, limit, isActive }: ListBannersQuery) {
    const { items, total } = await repository.list({ isActive }, { page, limit });
    return { items: items.map(toBannerDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { activeOnly = false } = {}) {
    const banner = await repository.findById(id);
    if (!banner || (activeOnly && !banner.isActive)) throw AppError.notFound('Banner not found');
    return toBannerDto(banner);
  },

  /** New banners go to the end of the carousel. */
  async create(input: CreateBannerInput, file: { buffer: Buffer } | undefined) {
    const image = await saveImage(file);
    try {
      const last = await BannerModel.findOne()
        .sort({ order: -1 })
        .select('order')
        .lean<Pick<Banner, 'order'>>()
        .exec();
      const { set } = splitCleared(input);
      return toBannerDto(await repository.create({ ...set, image, order: (last?.order ?? -1) + 1 }));
    } catch (error) {
      await storage.removePublicImage(image).catch(() => undefined);
      throw error;
    }
  },

  async update(id: string, input: UpdateBannerInput) {
    const { set, unset } = splitCleared(input);
    const banner = await repository.updateById(id, {
      $set: set,
      ...(Object.keys(unset).length > 0 && { $unset: unset }),
    } as unknown as Partial<Banner>);
    if (!banner) throw AppError.notFound('Banner not found');
    return toBannerDto(banner);
  },

  /** Replaces the picture; the old file is deleted once the new one is saved. */
  async setImage(id: string, file: { buffer: Buffer } | undefined) {
    const existing = await repository.findById(id);
    if (!existing) throw AppError.notFound('Banner not found');
    const image = await saveImage(file);
    const banner = await repository.updateById(id, { image } as Partial<Banner>);
    if (!banner) {
      await storage.removePublicImage(image).catch(() => undefined);
      throw AppError.notFound('Banner not found');
    }
    await storage.removePublicImage(existing.image).catch(() => undefined);
    return toBannerDto(banner);
  },

  async remove(id: string) {
    const banner = await BannerModel.findByIdAndDelete(id).lean<Banner>().exec();
    if (!banner) throw AppError.notFound('Banner not found');
    await storage.removePublicImage(banner.image).catch(() => undefined);
  },

  /** Puts the banners in the given order. The list must name every banner exactly once. */
  async reorder({ ids }: ReorderBannersInput) {
    const total = await BannerModel.countDocuments().exec();
    const found = await BannerModel.countDocuments({ _id: { $in: ids } }).exec();
    if (found !== ids.length || total !== ids.length) {
      throw AppError.conflict('The banner list has changed. Reload the page and try again.');
    }
    await BannerModel.bulkWrite(
      ids.map((id, order) => ({
        updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { $set: { order } } },
      })),
    );
    const items = await BannerModel.find().sort({ order: 1 }).lean<Banner[]>().exec();
    return items.map(toBannerDto);
  },
};
