import { MAX_PATIENT_RESCHEDULES } from '../appointments/index.js';
import { TeleconsultSettingsModel, type TeleconsultSettings } from './teleconsult.model.js';
import { DEFAULT_POLICY, type TeleconsultPolicy } from './teleconsult.policy.js';
import type { TeleconsultSettingsDto, UpdateTeleconsultSettingsInput } from './teleconsult.validators.js';

const KEYS = Object.keys(DEFAULT_POLICY) as (keyof TeleconsultPolicy)[];

/** Stored values over the defaults (a missing document or field means the default). */
const toPolicy = (s: Partial<TeleconsultSettings> | null): TeleconsultPolicy =>
  Object.fromEntries(KEYS.map((k) => [k, s?.[k] ?? DEFAULT_POLICY[k]])) as unknown as TeleconsultPolicy;

export const teleconsultSettingsService = {
  async policy(): Promise<TeleconsultPolicy> {
    return toPolicy(await TeleconsultSettingsModel.findOne({ key: 'teleconsult' }).lean().exec());
  },

  async get(): Promise<TeleconsultSettingsDto> {
    return { ...(await this.policy()), maxPatientReschedules: MAX_PATIENT_RESCHEDULES };
  },

  async update(input: UpdateTeleconsultSettingsInput): Promise<TeleconsultSettingsDto> {
    await TeleconsultSettingsModel.updateOne(
      { key: 'teleconsult' },
      { $set: input, $setOnInsert: { key: 'teleconsult' } },
      { upsert: true },
    ).exec();
    return this.get();
  },
};
