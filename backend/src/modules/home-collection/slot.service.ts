import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { addDaysTo, hospitalDateTime, hospitalToday } from './dates.js';
import { SlotCounterModel, type SlotCounter } from './booking.model.js';
import { closedReason, technicianWorks } from './schedule.js';
import type { SlotWindow } from './settings.model.js';
import type { ResolvedSettings } from './settings.service.js';
import type { Technician } from './technician.model.js';
import { technicianService } from './technician.service.js';
import type { SlotDayDto } from './home-collection.validators.js';

/** Bookable = this many technicians on duty, at most the configured capacity. */
export const capacityOf = (settings: ResolvedSettings, techs: Technician[], date: string, slot: SlotWindow) =>
  Math.min(settings.slotCapacity, techs.filter((t) => technicianWorks(t, date, slot)).length);

/** Problems with a date as a whole: in the past, too far ahead, or a closed day. */
export function dateProblem(settings: ResolvedSettings, date: string, now = new Date()) {
  const today = hospitalToday(now);
  if (date < today) return 'Pick today or a later date';
  if (date > addDaysTo(today, settings.maxDaysAhead))
    return `Bookings open ${settings.maxDaysAhead} days ahead`;
  return closedReason(settings, date);
}

export const slotService = {
  /** Every window of a day for a branch, with how many places are left. */
  async day(
    settings: ResolvedSettings,
    branchId: string,
    date: string,
    { now = new Date(), staff = false } = {},
  ): Promise<SlotDayDto> {
    const problem = dateProblem(settings, date, now);
    if (problem) return { date, closedReason: problem, slots: [] };
    const [techs, counters] = await Promise.all([
      technicianService.activeForBranch(branchId),
      SlotCounterModel.find({ branchId, date }).lean<SlotCounter[]>().exec(),
    ]);
    const booked = new Map(counters.map((c) => [c.start, c.booked]));
    return {
      date,
      slots: settings.slots.map((slot) => {
        const capacity = capacityOf(settings, techs, date, slot);
        const available = Math.max(capacity - (booked.get(slot.start) ?? 0), 0);
        const minutesAhead = (hospitalDateTime(date, slot.start).getTime() - now.getTime()) / 60_000;
        const reason =
          minutesAhead < (staff ? 0 : settings.minLeadMinutes)
            ? minutesAhead < 0
              ? 'This time has passed'
              : 'Too soon to book'
            : capacity === 0
              ? 'No technician on duty'
              : available === 0
                ? 'Fully booked'
                : undefined;
        return {
          start: slot.start,
          end: slot.end,
          capacity,
          available,
          bookable: !reason,
          ...(reason && { reason }),
        };
      }),
    };
  },

  /** The window if it can be booked now, else a 400/409 saying why. */
  async assertBookable(
    settings: ResolvedSettings,
    branchId: string,
    date: string,
    start: string,
    options: { now?: Date; staff?: boolean } = {},
  ) {
    const day = await this.day(settings, branchId, date, options);
    if (day.closedReason) throw AppError.badRequest(day.closedReason);
    const slot = day.slots.find((s) => s.start === start);
    if (!slot) throw AppError.badRequest('Pick one of the listed collection times');
    if (!slot.bookable) {
      const err =
        slot.reason === 'Fully booked'
          ? AppError.conflict('This time slot is fully booked. Please pick another.')
          : AppError.badRequest(slot.reason ?? 'This time slot cannot be booked');
      throw err;
    }
    return slot;
  },

  /**
   * Takes one place in a window, atomically: the counter only goes up while it is below
   * capacity, so two patients racing for the last place can't both get it.
   */
  async reserve(branchId: string, date: string, start: string, capacity: number): Promise<boolean> {
    if (capacity <= 0) return false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const counter = await SlotCounterModel.findOneAndUpdate(
          { branchId, date, start, booked: { $lt: capacity } },
          { $inc: { booked: 1 } },
          { upsert: true, returnDocument: 'after' },
        )
          .lean<SlotCounter>()
          .exec();
        return Boolean(counter);
      } catch (err) {
        // Either two first bookings raced to create the counter (try again: it exists now),
        // or the window is full (the filter missed an existing counter, so the upsert tried to
        // insert a second one).
        if (!isDuplicateKeyError(err)) throw err;
        const existing = await SlotCounterModel.findOne({ branchId, date, start }).lean<SlotCounter>().exec();
        if (existing && existing.booked >= capacity) return false;
      }
    }
    return false;
  },

  async release(branchId: string, date: string, start: string) {
    await SlotCounterModel.updateOne(
      { branchId, date, start, booked: { $gt: 0 } },
      { $inc: { booked: -1 } },
    ).exec();
  },
};
