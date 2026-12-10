import { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { imageExtension, storage, type PublicImage } from '../../infra/storage.js';
import { AboutModel, type AboutPage } from './about.model.js';
import {
  ABOUT_GALLERY_MAX,
  type AboutPageDto,
  type AddGalleryImageInput,
  type ReorderGalleryInput,
  type UpdateAboutInput,
  type UpdateGalleryImageInput,
} from './about.validators.js';

const KEY = { key: 'about' } as const;

const toDto = (p: AboutPage | null): AboutPageDto => ({
  ...(p?.heading && { heading: p.heading }),
  ...(p?.intro && { intro: p.intro }),
  ...(p?.story && { story: p.story }),
  ...(p?.vision && { vision: p.vision }),
  ...(p?.mission && { mission: p.mission }),
  values: (p?.values ?? []).map(({ title, text }) => ({ title, ...(text && { text }) })),
  stats: (p?.stats ?? []).map(({ value, label }) => ({ value, label })),
  facilities: (p?.facilities ?? []).map(({ title, text }) => ({ title, ...(text && { text }) })),
  achievements: (p?.achievements ?? []).map(({ year, title, text }) => ({
    ...(year && { year }),
    title,
    ...(text && { text }),
  })),
  ...(p?.commitment && { commitment: p.commitment }),
  showDepartments: p?.showDepartments ?? true,
  ...(p?.storyImage && { storyImageUrl: p.storyImage.url }),
  gallery: (p?.gallery ?? []).map((g) => ({
    id: g._id.toString(),
    url: g.image.url,
    ...(g.caption && { caption: g.caption }),
  })),
  ...(p?.updatedAt && { updatedAt: p.updatedAt.toISOString() }),
});

/** Files are removed only after the database no longer points at them; a failed delete is ignored. */
const discard = (image: PublicImage | undefined) =>
  image ? storage.removePublicImage(image).catch(() => undefined) : Promise.resolve();

async function readImage(file: { buffer: Buffer } | undefined) {
  if (!file) throw AppError.badRequest('Attach an image');
  const extension = imageExtension(file.buffer);
  if (!extension) throw AppError.badRequest('Upload a JPG, PNG or WebP image');
  return storage.savePublicImage(file.buffer, { folder: 'about', extension, fit: 'banner' });
}

export const aboutService = {
  async get(): Promise<AboutPageDto> {
    return toDto(await AboutModel.findOne(KEY).lean<AboutPage>().exec());
  },

  async update(input: UpdateAboutInput): Promise<AboutPageDto> {
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined) continue;
      if (value === '') unset[key] = 1;
      else set[key] = value;
    }
    const saved = await AboutModel.findOneAndUpdate(
      KEY,
      {
        $setOnInsert: KEY,
        ...(Object.keys(set).length && { $set: set }),
        ...(Object.keys(unset).length && { $unset: unset }),
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    )
      .lean<AboutPage>()
      .exec();
    return toDto(saved);
  },

  /** Replaces the picture beside the story; the old file is deleted once the new one is saved. */
  async setStoryImage(file: { buffer: Buffer } | undefined): Promise<AboutPageDto> {
    const image = await readImage(file);
    const previous = await AboutModel.findOneAndUpdate(
      KEY,
      { $setOnInsert: KEY, $set: { storyImage: image } },
      { upsert: true, returnDocument: 'before' },
    )
      .lean<AboutPage>()
      .exec();
    await discard(previous?.storyImage);
    return this.get();
  },

  async removeStoryImage(): Promise<AboutPageDto> {
    const previous = await AboutModel.findOneAndUpdate(
      KEY,
      { $unset: { storyImage: 1 } },
      { returnDocument: 'before' },
    )
      .lean<AboutPage>()
      .exec();
    await discard(previous?.storyImage);
    return this.get();
  },

  async addGalleryImage(
    input: AddGalleryImageInput,
    file: { buffer: Buffer } | undefined,
  ): Promise<AboutPageDto> {
    const current = await AboutModel.findOne(KEY, { gallery: 1 }).lean<AboutPage>().exec();
    if ((current?.gallery.length ?? 0) >= ABOUT_GALLERY_MAX) {
      throw AppError.badRequest(`The gallery holds up to ${ABOUT_GALLERY_MAX} photos. Remove one first.`);
    }
    const image = await readImage(file);
    // The size check in the filter keeps two uploads at once from going over the limit.
    const saved = await AboutModel.findOneAndUpdate(
      { ...KEY, [`gallery.${ABOUT_GALLERY_MAX - 1}`]: { $exists: false } },
      {
        $setOnInsert: KEY,
        $push: {
          gallery: { _id: new Types.ObjectId(), image, ...(input.caption && { caption: input.caption }) },
        },
      },
      { upsert: !current, returnDocument: 'after' },
    )
      .lean<AboutPage>()
      .exec();
    if (!saved) {
      await discard(image);
      throw AppError.badRequest(`The gallery holds up to ${ABOUT_GALLERY_MAX} photos. Remove one first.`);
    }
    return toDto(saved);
  },

  async updateGalleryImage(id: string, input: UpdateGalleryImageInput): Promise<AboutPageDto> {
    const saved = await AboutModel.findOneAndUpdate(
      { ...KEY, 'gallery._id': id },
      input.caption
        ? { $set: { 'gallery.$.caption': input.caption } }
        : { $unset: { 'gallery.$.caption': 1 } },
      { returnDocument: 'after' },
    )
      .lean<AboutPage>()
      .exec();
    if (!saved) throw AppError.notFound('Photo not found');
    return toDto(saved);
  },

  async reorderGallery({ ids }: ReorderGalleryInput): Promise<AboutPageDto> {
    const current = await AboutModel.findOne(KEY).lean<AboutPage>().exec();
    const gallery = current?.gallery ?? [];
    const byId = new Map(gallery.map((g) => [g._id.toString(), g]));
    if (ids.length !== gallery.length || ids.some((id) => !byId.has(id))) {
      throw AppError.badRequest('Send every gallery photo exactly once');
    }
    const saved = await AboutModel.findOneAndUpdate(
      KEY,
      { $set: { gallery: ids.map((id) => byId.get(id)!) } },
      { returnDocument: 'after' },
    )
      .lean<AboutPage>()
      .exec();
    return toDto(saved);
  },

  async removeGalleryImage(id: string): Promise<AboutPageDto> {
    const previous = await AboutModel.findOneAndUpdate(
      { ...KEY, 'gallery._id': id },
      { $pull: { gallery: { _id: id } } },
      { returnDocument: 'before' },
    )
      .lean<AboutPage>()
      .exec();
    if (!previous) throw AppError.notFound('Photo not found');
    await discard(previous.gallery.find((g) => g._id.toString() === id)?.image);
    return this.get();
  },
};
