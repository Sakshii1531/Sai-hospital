import type { Doctor, Schemas } from '@/types/api';

type Slot = Schemas['Availability']['slots'][number];
export interface SharedSlot {
  time: string;
  available: boolean;
  /** Who would see the patient then: the first free doctor, the lowest fee first. */
  doctorId?: string;
}

/**
 * The times at which any of the doctors is free, for a visit booked by speciality. Each time is
 * given to one free doctor, so the patient knows who they will see and what it costs.
 */
export function sharedSlots(
  doctors: Array<Pick<Doctor, 'id' | 'consultationFee'>>,
  slotsOf: (doctorId: string) => Array<Pick<Slot, 'time' | 'available'>>,
): SharedSlot[] {
  const byTime = new Map<string, SharedSlot>();
  for (const doctor of [...doctors].sort((a, b) => a.consultationFee - b.consultationFee)) {
    for (const { time, available } of slotsOf(doctor.id)) {
      if (byTime.get(time)?.available) continue;
      byTime.set(time, available ? { time, available, doctorId: doctor.id } : { time, available });
    }
  }
  return [...byTime.values()].sort((a, b) => a.time.localeCompare(b.time));
}
