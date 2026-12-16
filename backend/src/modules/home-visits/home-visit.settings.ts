import type { Types } from 'mongoose';

import { branchService } from '../branches/index.js';
import { HomeVisitSettingsModel, type HomeVisitSettings } from './home-visit.model.js';
import { DEFAULT_RULES, type HomeVisitRules } from './home-visit.policy.js';
import type {
  HomeVisitConfigDto,
  HomeVisitSettingsDto,
  UpdateHomeVisitSettingsInput,
} from './home-visit.validators.js';

const KEY = 'home_visit';
const FIELDS = Object.keys(DEFAULT_RULES) as (keyof HomeVisitRules)[];

const load = () => HomeVisitSettingsModel.findOne({ key: KEY }).lean<HomeVisitSettings>().exec();

/** Stored values over the defaults (a missing document or field means the default). */
const resolve = (saved: HomeVisitSettings | null): HomeVisitRules =>
  Object.fromEntries(
    FIELDS.map((k) => [k, saved?.[k as keyof HomeVisitSettings] ?? DEFAULT_RULES[k]]),
  ) as unknown as HomeVisitRules;

const branchName = async (id: string) =>
  (await branchService.getById(id).catch(() => null))?.name ?? 'Unknown branch';

export const homeVisitSettingsService = {
  async rules(): Promise<HomeVisitRules> {
    return resolve(await load());
  },

  /** What patients may know before booking: the fees and rules, not the areas. */
  async config(): Promise<HomeVisitConfigDto> {
    const r = await this.rules();
    return {
      enabled: r.enabled,
      defaultFee: r.defaultFee,
      visitMinutes: r.visitMinutes,
      travelBufferMinutes: r.travelBufferMinutes,
      minNoticeHours: r.minNoticeHours,
      maxDaysAhead: r.maxDaysAhead,
      freeCancellationHours: r.freeCancellationHours,
      lateCancellationFee: r.lateCancellationFee,
      missedVisitFee: r.missedVisitFee,
      validityDays: r.validityDays,
      rescheduleCutoffHours: r.rescheduleCutoffHours,
      maxReschedules: r.maxReschedules,
    };
  },

  async get(): Promise<HomeVisitSettingsDto> {
    const saved = await load();
    const r = resolve(saved);
    const ids = [...new Set([...r.areas, ...r.radii].map((x) => x.branchId.toString()))];
    const names = new Map(await Promise.all(ids.map(async (id) => [id, await branchName(id)] as const)));
    return {
      ...(await this.config()),
      areas: r.areas.map((a) => ({
        pincode: a.pincode,
        area: a.area,
        branchId: a.branchId.toString(),
        branchName: names.get(a.branchId.toString())!,
        fee: typeof a.fee === 'number' ? a.fee : null,
        isActive: a.isActive,
      })),
      radii: r.radii.map((x) => ({
        branchId: x.branchId.toString(),
        branchName: names.get(x.branchId.toString())!,
        km: x.km,
      })),
      autoMissAfterMinutes: r.autoMissAfterMinutes,
      ...(saved?.updatedAt && { updatedAt: saved.updatedAt.toISOString() }),
    };
  },

  /** Saves the given fields (lists are replaced whole). */
  async update(input: UpdateHomeVisitSettingsInput): Promise<HomeVisitSettingsDto> {
    const branches = new Set([...(input.areas ?? []), ...(input.radii ?? [])].map((x) => x.branchId));
    for (const id of branches) await branchService.assertAssignable(id);
    const set = {
      ...input,
      ...(input.areas && {
        areas: input.areas.map((a) => ({ ...a, branchId: a.branchId as unknown as Types.ObjectId })),
      }),
    };
    await HomeVisitSettingsModel.updateOne(
      { key: KEY },
      { $set: set, $setOnInsert: { key: KEY } },
      { upsert: true, runValidators: true },
    ).exec();
    return this.get();
  },
};
