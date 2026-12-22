import type { TeleconsultSettings } from '@/types/api';

export type NumberKey = Exclude<
  keyof TeleconsultSettings,
  'enabled' | 'rescheduleAfterMissed' | 'maxPatientReschedules'
>;

/** Each number setting: label, hint and the range the server accepts. */
export const NUMBER_FIELDS: Array<{ key: NumberKey; label: string; hint: string; min: number; max: number }> =
  [
    {
      key: 'minNoticeMinutes',
      label: 'Book at least (min before start)',
      hint: 'Closer online slots are not offered to patients.',
      min: 0,
      max: 2880,
    },
    {
      key: 'paymentHoldMinutes',
      label: 'Hold slot for payment (min)',
      hint: 'Released if not paid by then, or at the start.',
      min: 5,
      max: 60,
    },
    {
      key: 'reminderMinutesBefore',
      label: 'Reminder before start (min)',
      hint: 'Sent to the patient and the doctor.',
      min: 5,
      max: 1440,
    },
    {
      key: 'joinOpensMinutesBefore',
      label: 'Room opens before start (min)',
      hint: 'When "Join" becomes available.',
      min: 0,
      max: 60,
    },
    {
      key: 'graceMinutes',
      label: 'Grace period (min)',
      hint: 'Wait this long for someone to join before the call is closed as missed.',
      min: 5,
      max: 60,
    },
    {
      key: 'fullRefundHoursBefore',
      label: 'Full refund if cancelled (hours before)',
      hint: 'Earlier cancellations get everything back.',
      min: 0,
      max: 168,
    },
    {
      key: 'lateCancelRefundPercent',
      label: 'Late cancellation refund (%)',
      hint: 'Refund for cancellations after that.',
      min: 0,
      max: 100,
    },
    {
      key: 'missedRefundPercent',
      label: 'Refund when the patient misses it (%)',
      hint: 'Usually 0.',
      min: 0,
      max: 100,
    },
  ];

/** Fields whose value is out of the allowed range (empty means valid). */
export function settingsProblems(values: Record<NumberKey, number>) {
  return NUMBER_FIELDS.filter(({ key, min, max }) => {
    const v = values[key];
    return !Number.isInteger(v) || v < min || v > max;
  }).map(({ key, min, max }) => ({ key, message: `Between ${min} and ${max}` }));
}
