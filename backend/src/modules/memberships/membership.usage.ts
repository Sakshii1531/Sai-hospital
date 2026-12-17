import type { Types } from 'mongoose';

/** What one kind of booking took from a membership: how many bookings, and the rupees they saved. */
export interface MembershipUsage {
  /** e.g. "Doctor consultations". */
  label: string;
  count: number;
  /** Rupees taken off by the membership (free consultations count at the fee they waived). */
  saved: number;
}

type UsageSource = (membershipId: Types.ObjectId) => Promise<MembershipUsage | null>;

/**
 * Modules whose bookings use membership benefits (appointments, lab orders, home collection) register
 * here, like payables: memberships never imports them, so there are no import cycles.
 */
const sources = new Map<string, UsageSource>();

export function registerMembershipUsage(name: string, source: UsageSource) {
  sources.set(name, source);
}

/** Every booking that used this membership's benefits, by kind (kinds with none left out). */
export async function usageOf(membershipId: Types.ObjectId): Promise<MembershipUsage[]> {
  const found = await Promise.all([...sources.values()].map((source) => source(membershipId)));
  return found.filter((u): u is MembershipUsage => u !== null && u.count > 0);
}
