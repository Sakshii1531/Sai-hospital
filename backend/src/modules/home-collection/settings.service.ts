import { AppError } from '../../core/errors.js';
import { branchService } from '../branches/index.js';
import { slotsProblem } from './schedule.js';
import {
  HomeCollectionSettingsModel,
  NOTIFICATION_EVENTS,
  type HomeCollectionSettings,
  type ServiceArea,
} from './settings.model.js';
import { DEFAULT_TEMPLATES, TEMPLATE_VARIABLES } from './templates.js';
import type {
  HomeCollectionSettingsDto,
  PublicConfigDto,
  UpdateHomeCollectionSettingsInput,
} from './home-collection.validators.js';

/** Every setting, with the defaults filled in. */
export type ResolvedSettings = Omit<HomeCollectionSettings, '_id' | 'key' | 'createdAt' | 'updatedAt'> & {
  updatedAt?: Date;
};

/** A fresh install starts with sensible rules; nothing is serviceable until PIN codes are added. */
export const DEFAULT_SETTINGS: ResolvedSettings = {
  enabled: true,
  areas: [],
  collectionCharge: 100,
  freeCollectionAbove: 1000,
  taxPercent: 0,
  slots: [
    { start: '07:00', end: '08:00' },
    { start: '08:00', end: '09:00' },
    { start: '09:00', end: '10:00' },
    { start: '10:00', end: '11:00' },
    { start: '11:00', end: '12:00' },
    { start: '16:00', end: '17:00' },
    { start: '17:00', end: '18:00' },
  ],
  slotCapacity: 4,
  workingDays: [0, 1, 2, 3, 4, 5, 6],
  holidays: [],
  maxDaysAhead: 14,
  minLeadMinutes: 120,
  paymentHoldMinutes: 15,
  allowOnlinePayment: true,
  allowCashOnCollection: true,
  collectionOtp: false,
  freeCancellationHours: 4,
  lateCancellationFeePercent: 10,
  rescheduleCutoffHours: 2,
  maxReschedules: 2,
  channels: { email: true, sms: true, whatsapp: false },
  templates: [],
};

const KEY = 'home_collection';

function resolve(saved: HomeCollectionSettings | null): ResolvedSettings {
  const result = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  if (saved) {
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      const value = (saved as unknown as Record<string, unknown>)[key];
      if (value !== undefined && value !== null) result[key] = value;
    }
    if (saved.refundPolicyText) result.refundPolicyText = saved.refundPolicyText;
    result.updatedAt = saved.updatedAt;
  }
  return result as ResolvedSettings;
}

export const homeCollectionSettingsService = {
  async get(): Promise<ResolvedSettings> {
    return resolve(
      await HomeCollectionSettingsModel.findOne({ key: KEY }).lean<HomeCollectionSettings>().exec(),
    );
  },

  /** The active area for a PIN code, or null when the hospital doesn't collect there. */
  async areaFor(pincode: string): Promise<ServiceArea | null> {
    const settings = await this.get();
    return settings.areas.find((a) => a.pincode === pincode && a.isActive) ?? null;
  },

  async publicConfig(): Promise<PublicConfigDto> {
    const s = await this.get();
    return {
      enabled: s.enabled,
      collectionCharge: s.collectionCharge,
      freeCollectionAbove: s.freeCollectionAbove,
      taxPercent: s.taxPercent,
      allowOnlinePayment: s.allowOnlinePayment,
      allowCashOnCollection: s.allowCashOnCollection,
      maxDaysAhead: s.maxDaysAhead,
      freeCancellationHours: s.freeCancellationHours,
      lateCancellationFeePercent: s.lateCancellationFeePercent,
      rescheduleCutoffHours: s.rescheduleCutoffHours,
      maxReschedules: s.maxReschedules,
      ...(s.refundPolicyText && { refundPolicyText: s.refundPolicyText }),
      paymentHoldMinutes: s.paymentHoldMinutes,
      cities: [...new Set(s.areas.filter((a) => a.isActive).map((a) => a.city))].sort(),
    };
  },

  async toDto(s: ResolvedSettings): Promise<HomeCollectionSettingsDto> {
    const branchIds = [...new Set(s.areas.map((a) => a.branchId.toString()))];
    const names = new Map(
      await Promise.all(
        branchIds.map(
          async (id) => [id, (await branchService.getById(id).catch(() => null))?.name ?? 'Unknown'] as const,
        ),
      ),
    );
    return {
      enabled: s.enabled,
      areas: s.areas.map((a) => ({
        pincode: a.pincode,
        area: a.area,
        city: a.city,
        branchId: a.branchId.toString(),
        branchName: names.get(a.branchId.toString()) ?? '',
        extraCharge: a.extraCharge,
        isActive: a.isActive,
      })),
      collectionCharge: s.collectionCharge,
      freeCollectionAbove: s.freeCollectionAbove,
      taxPercent: s.taxPercent,
      slots: s.slots.map(({ start, end }) => ({ start, end })),
      slotCapacity: s.slotCapacity,
      workingDays: [...s.workingDays].sort(),
      holidays: s.holidays
        .map(({ date, reason }) => ({ date, reason }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      maxDaysAhead: s.maxDaysAhead,
      minLeadMinutes: s.minLeadMinutes,
      paymentHoldMinutes: s.paymentHoldMinutes,
      allowOnlinePayment: s.allowOnlinePayment,
      allowCashOnCollection: s.allowCashOnCollection,
      collectionOtp: s.collectionOtp,
      freeCancellationHours: s.freeCancellationHours,
      lateCancellationFeePercent: s.lateCancellationFeePercent,
      rescheduleCutoffHours: s.rescheduleCutoffHours,
      maxReschedules: s.maxReschedules,
      ...(s.refundPolicyText && { refundPolicyText: s.refundPolicyText }),
      channels: { email: s.channels.email, sms: s.channels.sms, whatsapp: s.channels.whatsapp },
      templates: NOTIFICATION_EVENTS.map((event) => {
        const saved = s.templates.find((t) => t.event === event);
        return {
          event,
          title: saved?.title ?? DEFAULT_TEMPLATES[event].title,
          body: saved?.body ?? DEFAULT_TEMPLATES[event].body,
          isDefault: !saved,
        };
      }),
      templateVariables: [...TEMPLATE_VARIABLES],
      ...(s.updatedAt && { updatedAt: s.updatedAt.toISOString() }),
    };
  },

  /**
   * Saves the given fields (arrays are replaced whole). Returns the settings before and after,
   * so the caller can react to new holidays.
   */
  async update(input: UpdateHomeCollectionSettingsInput) {
    if (input.slots) {
      const problem = slotsProblem(input.slots);
      if (problem) throw AppError.badRequest(problem);
    }
    for (const branchId of new Set(input.areas?.map((a) => a.branchId) ?? [])) {
      await branchService.assertAssignable(branchId);
    }
    const before = await this.get();
    const after = { ...before, ...input } as ResolvedSettings;
    if (!after.allowOnlinePayment && !after.allowCashOnCollection) {
      throw AppError.badRequest('Allow at least one way to pay');
    }
    // Templates equal to the default are not stored, so later default improvements apply.
    const templates = input.templates?.filter(
      (t) => t.title !== DEFAULT_TEMPLATES[t.event].title || t.body !== DEFAULT_TEMPLATES[t.event].body,
    );
    const { refundPolicyText, ...rest } = input;
    const set = { ...rest, ...(templates && { templates }), ...(refundPolicyText && { refundPolicyText }) };
    await HomeCollectionSettingsModel.updateOne(
      { key: KEY },
      {
        $setOnInsert: { key: KEY },
        ...(Object.keys(set).length > 0 && { $set: set }),
        // "" clears the text.
        ...(refundPolicyText === '' && { $unset: { refundPolicyText: 1 } }),
      },
      { upsert: true, runValidators: true },
    ).exec();
    return { before, after: await this.get() };
  },
};
