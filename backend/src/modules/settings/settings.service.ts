import { AppError } from '../../core/errors.js';
import { imageExtension, storage } from '../../infra/storage.js';
import { SettingsModel, type FollowUpCharge, type SiteSettings } from './settings.model.js';
import type { SiteSettingsDto, UpdateSettingsInput } from './settings.validators.js';

/** Pictures admins can upload: the logo, the home banner and the FAQ section's. */
export type SiteImageSlot = 'logo' | 'heroImage' | 'faqImage';

/** Minutes a late patient can still check in, until an admin sets another value. */
export const DEFAULT_MISSED_GRACE_MINUTES = 15;

/** Lab rules until an admin sets others. */
export const DEFAULT_LAB_VALIDITY_DAYS = 2;
export const DEFAULT_LAB_HOURS = { opensAt: '07:00', closesAt: '19:00', fastingEndsAt: '10:00' };

/** Used until an admin saves a name in Settings. */
export const DEFAULT_HOSPITAL_NAME = 'Sai Hospital';

export interface FollowUpRule {
  charge: FollowUpCharge;
  /** Only for `discounted`. */
  discountPercent: number;
  /** Days after the visit the follow-up must take place in. */
  validityDays: number;
}

const toDto = (s: SiteSettings | null): SiteSettingsDto => ({
  hospitalName: s?.hospitalName || DEFAULT_HOSPITAL_NAME,
  ...(s?.logo && { logoUrl: s.logo.url }),
  ...(s?.themeColor && { themeColor: s.themeColor }),
  ...(s?.heroTitle && { heroTitle: s.heroTitle }),
  ...(s?.heroText && { heroText: s.heroText }),
  ...(s?.supportPhone && { supportPhone: s.supportPhone }),
  ...(s?.emergencyPhone && { emergencyPhone: s.emergencyPhone }),
  ...(s?.supportEmail && { supportEmail: s.supportEmail }),
  ...(s?.supportHours && { supportHours: s.supportHours }),
  chatEnabled: s?.chatEnabled ?? true,
  appointmentValidityDays: s?.appointmentValidityDays ?? 0,
  missedGraceMinutes: s?.missedGraceMinutes ?? DEFAULT_MISSED_GRACE_MINUTES,
  // Until an admin decides otherwise a follow-up costs the same as any visit.
  followUpCharge: s?.followUpCharge ?? 'full',
  followUpDiscountPercent: s?.followUpDiscountPercent ?? 50,
  followUpValidityDays: s?.followUpValidityDays ?? 7,
  labValidityDays: s?.labValidityDays ?? DEFAULT_LAB_VALIDITY_DAYS,
  labOpensAt: s?.labOpensAt ?? DEFAULT_LAB_HOURS.opensAt,
  labClosesAt: s?.labClosesAt ?? DEFAULT_LAB_HOURS.closesAt,
  fastingWindowEndsAt: s?.fastingWindowEndsAt ?? DEFAULT_LAB_HOURS.fastingEndsAt,
  labExpiryRefundPercent: s?.labExpiryRefundPercent ?? 0,
  ...(s?.instagramUrl && { instagramUrl: s.instagramUrl }),
  ...(s?.xUrl && { xUrl: s.xUrl }),
  ...(s?.facebookUrl && { facebookUrl: s.facebookUrl }),
  ...(s?.linkedinUrl && { linkedinUrl: s.linkedinUrl }),
  ...(s?.heroImage && { heroImageUrl: s.heroImage.url }),
  ...(s?.faqImage && { faqImageUrl: s.faqImage.url }),
  ...(s?.updatedAt && { updatedAt: s.updatedAt.toISOString() }),
});

export const settingsService = {
  async get(): Promise<SiteSettingsDto> {
    return toDto(await SettingsModel.findOne({ key: 'site' }).lean<SiteSettings>().exec());
  },

  /** The hospital's name for other modules (emails). */
  async hospitalName() {
    return (await this.get()).hospitalName;
  },

  /** Raw flag for other modules (support chat). */
  async isChatEnabled() {
    return (await this.get()).chatEnabled;
  },

  /** Days after the appointment date a booking can still be checked in (appointments). */
  async appointmentValidityDays() {
    return (await this.get()).appointmentValidityDays;
  },

  /** How long a booking stays usable: grace after the slot time, and validity days after its date. */
  async appointmentRules() {
    const s = await this.get();
    return { validityDays: s.appointmentValidityDays, graceMinutes: s.missedGraceMinutes };
  },

  /** Hospital lab visits: how long a booking stays valid, and the lab's hours (lab orders). */
  async labRules() {
    const s = await this.get();
    return {
      validityDays: s.labValidityDays,
      opensAt: s.labOpensAt,
      closesAt: s.labClosesAt,
      fastingEndsAt: s.fastingWindowEndsAt,
      expiryRefundPercent: s.labExpiryRefundPercent,
    };
  },

  /** What a follow-up visit costs (appointments). */
  async followUpRule(): Promise<FollowUpRule> {
    const s = await this.get();
    return {
      charge: s.followUpCharge,
      discountPercent: s.followUpDiscountPercent,
      validityDays: s.followUpValidityDays,
    };
  },

  async update(input: UpdateSettingsInput): Promise<SiteSettingsDto> {
    if (input.labOpensAt || input.labClosesAt || input.fastingWindowEndsAt) {
      const now = await this.get();
      const opens = input.labOpensAt ?? now.labOpensAt;
      const closes = input.labClosesAt ?? now.labClosesAt;
      const fastingEnds = input.fastingWindowEndsAt ?? now.fastingWindowEndsAt;
      if (!(opens < fastingEnds && fastingEnds <= closes)) {
        throw AppError.badRequest(
          'The lab must open before the fasting window ends, and that before it closes',
        );
      }
    }
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    for (const [key, value] of Object.entries(input)) {
      if (value === undefined) continue;
      if (value === '') unset[key] = 1;
      else set[key] = value;
    }
    const saved = await SettingsModel.findOneAndUpdate(
      { key: 'site' },
      {
        $setOnInsert: { key: 'site' },
        ...(Object.keys(set).length && { $set: set }),
        ...(Object.keys(unset).length && { $unset: unset }),
      },
      { upsert: true, new: true, runValidators: true },
    )
      .lean<SiteSettings>()
      .exec();
    return toDto(saved);
  },

  /** Replaces a website picture; the old file is deleted once the new one is saved. */
  async setImage(slot: SiteImageSlot, file: { buffer: Buffer } | undefined): Promise<SiteSettingsDto> {
    if (!file) throw AppError.badRequest('Attach an image');
    const extension = imageExtension(file.buffer);
    if (!extension) throw AppError.badRequest('Upload a JPG, PNG or WebP image');

    const image = await storage.savePublicImage(file.buffer, { folder: 'site', extension, fit: 'banner' });
    const previous = await SettingsModel.findOneAndUpdate(
      { key: 'site' },
      { $setOnInsert: { key: 'site' }, $set: { [slot]: image } },
      { upsert: true, new: false },
    )
      .lean<SiteSettings>()
      .exec();
    if (previous?.[slot]) await storage.removePublicImage(previous[slot]).catch(() => undefined);
    return this.get();
  },

  async removeImage(slot: SiteImageSlot): Promise<SiteSettingsDto> {
    const previous = await SettingsModel.findOneAndUpdate(
      { key: 'site' },
      { $unset: { [slot]: 1 } },
      { new: false },
    )
      .lean<SiteSettings>()
      .exec();
    if (previous?.[slot]) await storage.removePublicImage(previous[slot]).catch(() => undefined);
    return this.get();
  },
};
