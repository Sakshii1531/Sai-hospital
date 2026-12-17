import { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import { buildPaginationMeta, toSkip } from '../../core/http/pagination.js';
import { hospitalToday } from '../../core/time/hospital-time.js';
import { imageExtension, storage } from '../../infra/storage.js';
import { AnnouncementModel, type Announcement } from './announcement.model.js';
import type {
  AnnouncementDto,
  CreateAnnouncementInput,
  ListAnnouncementsQuery,
  ReorderAnnouncementsInput,
  UpdateAnnouncementInput,
} from './announcement.validators.js';

type BranchRef = { _id: Types.ObjectId; name: string };
type Loaded = Omit<Announcement, 'branchId'> & { branchId?: Types.ObjectId | BranchRef | null };

const populateBranch = { path: 'branchId', select: 'name' };

function stateOf(a: Pick<Announcement, 'isActive' | 'startDate' | 'endDate'>, today = hospitalToday()) {
  if (!a.isActive) return 'hidden' as const;
  if (a.endDate && a.endDate < today) return 'ended' as const;
  if (a.startDate && a.startDate > today) return 'scheduled' as const;
  return 'live' as const;
}

const toDto = (a: Loaded, today = hospitalToday()): AnnouncementDto => {
  const branch = a.branchId && 'name' in a.branchId ? a.branchId : undefined;
  return {
    id: a._id.toString(),
    kind: a.kind,
    title: a.title,
    ...(a.description && { description: a.description }),
    ...(a.image && { imageUrl: a.image.url }),
    ...(a.badge && { badge: a.badge }),
    ...(a.ctaLink && { ctaLink: a.ctaLink }),
    ...(a.ctaLabel && { ctaLabel: a.ctaLabel }),
    ...(branch && { branch: { id: branch._id.toString(), name: branch.name } }),
    ...(a.startDate && { startDate: a.startDate }),
    ...(a.endDate && { endDate: a.endDate }),
    order: a.order,
    isActive: a.isActive,
    state: stateOf(a, today),
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
};

const OPTIONAL = ['description', 'badge', 'ctaLink', 'ctaLabel', 'branchId', 'startDate', 'endDate'] as const;

/** An empty optional field means "none": stored as missing, not as "". */
function splitCleared(input: Partial<Record<string, unknown>>) {
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (value === '' && (OPTIONAL as readonly string[]).includes(key)) unset[key] = 1;
    else set[key] = value;
  }
  return { set, unset };
}

/** What visitors see now: active, within its dates, for every branch or the one asked for. */
function liveFilter(today: string, branchId?: string) {
  return {
    isActive: true,
    $and: [
      { $or: [{ startDate: { $exists: false } }, { startDate: { $lte: today } }] },
      { $or: [{ endDate: { $exists: false } }, { endDate: { $gte: today } }] },
      branchId
        ? { $or: [{ branchId: { $exists: false } }, { branchId: new Types.ObjectId(branchId) }] }
        : { branchId: { $exists: false } },
    ],
  };
}

async function findLoaded(id: string) {
  if (!Types.ObjectId.isValid(id)) return null;
  return AnnouncementModel.findById(id).populate(populateBranch).lean<Loaded>().exec();
}

/** Checks the upload is a real JPG/PNG/WebP and stores it as a public image. */
async function saveImage(file: { buffer: Buffer } | undefined) {
  if (!file) throw AppError.badRequest('Attach the image');
  const extension = imageExtension(file.buffer);
  if (!extension) throw AppError.badRequest('Upload a JPG, PNG or WebP image');
  return storage.savePublicImage(file.buffer, { folder: 'announcements', extension, fit: 'banner' });
}

export const announcementService = {
  /**
   * Admins (`all`): every item, any state, filtered as asked. Visitors: what is live now, for
   * every branch and the one they picked.
   */
  async list({ page, limit, kind, isActive, branchId }: ListAnnouncementsQuery, { all = false } = {}) {
    const today = hospitalToday();
    const filter = all
      ? {
          ...(kind && { kind }),
          ...(isActive !== undefined && { isActive }),
          ...(branchId && { branchId: new Types.ObjectId(branchId) }),
        }
      : { ...(kind && { kind }), ...liveFilter(today, branchId) };
    const [items, total] = await Promise.all([
      AnnouncementModel.find(filter)
        .sort({ kind: 1, order: 1, createdAt: 1 })
        .skip(toSkip({ page, limit }))
        .limit(limit)
        .populate(populateBranch)
        .lean<Loaded[]>()
        .exec(),
      AnnouncementModel.countDocuments(filter).exec(),
    ]);
    return { items: items.map((a) => toDto(a, today)), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, { liveOnly = false } = {}) {
    const found = await findLoaded(id);
    if (!found || (liveOnly && stateOf(found) !== 'live')) throw AppError.notFound('Not found');
    return toDto(found);
  },

  /** New items go to the end of their kind's list. */
  async create(input: CreateAnnouncementInput) {
    const last = await AnnouncementModel.findOne({ kind: input.kind })
      .sort({ order: -1 })
      .select('order')
      .lean<Pick<Announcement, 'order'>>()
      .exec();
    const { set } = splitCleared(input);
    const created = await AnnouncementModel.create({ ...set, order: (last?.order ?? -1) + 1 });
    return this.getById(created._id.toString());
  },

  async update(id: string, input: UpdateAnnouncementInput) {
    const existing = await AnnouncementModel.findById(id).lean<Announcement>().exec();
    if (!existing) throw AppError.notFound('Not found');
    // The dates together, as they will be.
    const start = input.startDate === undefined ? existing.startDate : input.startDate || undefined;
    const end = input.endDate === undefined ? existing.endDate : input.endDate || undefined;
    if (start && end && start > end)
      throw AppError.badRequest('The last day must be on or after the first day');
    const { set, unset } = splitCleared(input);
    // Moved to the other kind: to the end of that list.
    if (input.kind && input.kind !== existing.kind) {
      const last = await AnnouncementModel.findOne({ kind: input.kind })
        .sort({ order: -1 })
        .select('order')
        .lean<Pick<Announcement, 'order'>>()
        .exec();
      set.order = (last?.order ?? -1) + 1;
    }
    await AnnouncementModel.updateOne(
      { _id: id },
      { ...(Object.keys(set).length && { $set: set }), ...(Object.keys(unset).length && { $unset: unset }) },
    ).exec();
    return this.getById(id);
  },

  /** Adds or replaces the picture; the old file is deleted once the new one is saved. */
  async setImage(id: string, file: { buffer: Buffer } | undefined) {
    const existing = await AnnouncementModel.findById(id).lean<Announcement>().exec();
    if (!existing) throw AppError.notFound('Not found');
    const image = await saveImage(file);
    const done = await AnnouncementModel.updateOne({ _id: id }, { $set: { image } }).exec();
    if (!done.matchedCount) {
      await storage.removePublicImage(image).catch(() => undefined);
      throw AppError.notFound('Not found');
    }
    if (existing.image) await storage.removePublicImage(existing.image).catch(() => undefined);
    return this.getById(id);
  },

  async removeImage(id: string) {
    const existing = await AnnouncementModel.findByIdAndUpdate(id, { $unset: { image: 1 } })
      .lean<Announcement>()
      .exec();
    if (!existing) throw AppError.notFound('Not found');
    if (existing.image) await storage.removePublicImage(existing.image).catch(() => undefined);
    return this.getById(id);
  },

  async remove(id: string) {
    const removed = await AnnouncementModel.findByIdAndDelete(id).lean<Announcement>().exec();
    if (!removed) throw AppError.notFound('Not found');
    if (removed.image) await storage.removePublicImage(removed.image).catch(() => undefined);
  },

  /** Puts one kind's items in the given order. The list must name every item of that kind once. */
  async reorder({ kind, ids }: ReorderAnnouncementsInput) {
    const total = await AnnouncementModel.countDocuments({ kind }).exec();
    const found = await AnnouncementModel.countDocuments({ kind, _id: { $in: ids } }).exec();
    if (found !== ids.length || total !== ids.length)
      throw AppError.conflict('The list has changed. Reload the page and try again.');
    await AnnouncementModel.bulkWrite(
      ids.map((id, order) => ({
        updateOne: { filter: { _id: new Types.ObjectId(id) }, update: { $set: { order } } },
      })),
    );
    const items = await AnnouncementModel.find({ kind })
      .sort({ order: 1 })
      .populate(populateBranch)
      .lean<Loaded[]>()
      .exec();
    return items.map((a) => toDto(a));
  },
};
