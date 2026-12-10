import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { isDuplicateKeyError } from '../../core/errors.js';
import { userService } from '../users/index.js';
import { ActivityModel, type Activity, type ActivityActor } from './activity.model.js';
import type { ActivityDto } from './home-collection.validators.js';

export interface LogInput {
  bookingId: Types.ObjectId | string;
  action: string;
  fromStatus?: string;
  toStatus?: string;
  /** Omit for automatic changes. */
  actor?: AuthUser;
  sampleId?: Types.ObjectId | string;
  note?: string;
  visibleToPatient?: boolean;
  clientEventId?: string;
  occurredAt?: Date;
}

/** The name as it was when they acted, so renamed or deleted accounts keep a readable history. */
async function actorOf(user: AuthUser): Promise<ActivityActor> {
  const name = (await userService.getById(user.id).catch(() => null))?.name ?? 'Unknown user';
  return { id: new Types.ObjectId(user.id), name, role: user.role };
}

/** A device clock far in the future (or past) is not trusted for the timeline. */
function sensibleTime(at: Date | undefined) {
  const now = Date.now();
  if (!at || Number.isNaN(at.getTime())) return new Date(now);
  return at.getTime() > now + 5 * 60_000 || at.getTime() < now - 2 * 86_400_000 ? new Date(now) : at;
}

export const toActivityDto = (a: Activity): ActivityDto => ({
  id: a._id.toString(),
  action: a.action,
  ...(a.fromStatus && { fromStatus: a.fromStatus }),
  ...(a.toStatus && { toStatus: a.toStatus }),
  ...(a.actor && { actor: { id: a.actor.id.toString(), name: a.actor.name, role: a.actor.role } }),
  ...(a.sampleId && { sampleId: a.sampleId.toString() }),
  ...(a.note && { note: a.note }),
  visibleToPatient: a.visibleToPatient,
  occurredAt: a.occurredAt.toISOString(),
  createdAt: a.createdAt.toISOString(),
});

export const activityService = {
  /**
   * Appends one entry. Returns false when the same clientEventId was already recorded for the
   * booking (a retried request), so the caller can skip applying it twice.
   */
  async log(input: LogInput): Promise<boolean> {
    try {
      await ActivityModel.create({
        bookingId: input.bookingId,
        action: input.action,
        ...(input.fromStatus && { fromStatus: input.fromStatus }),
        ...(input.toStatus && { toStatus: input.toStatus }),
        ...(input.actor && { actor: await actorOf(input.actor) }),
        ...(input.sampleId && { sampleId: input.sampleId }),
        ...(input.note && { note: input.note }),
        visibleToPatient: input.visibleToPatient ?? false,
        ...(input.clientEventId && { clientEventId: input.clientEventId }),
        occurredAt: sensibleTime(input.occurredAt),
      });
      return true;
    } catch (err) {
      if (input.clientEventId && isDuplicateKeyError(err)) return false;
      throw err;
    }
  },

  /** Whether a visit update was already applied. */
  async seen(bookingId: string, clientEventId: string) {
    return (await ActivityModel.exists({ bookingId, clientEventId })) !== null;
  },

  async forBooking(bookingId: string, { patientView = false } = {}) {
    return ActivityModel.find({ bookingId, ...(patientView && { visibleToPatient: true }) })
      .sort({ occurredAt: 1, _id: 1 })
      .lean<Activity[]>()
      .exec();
  },
};
