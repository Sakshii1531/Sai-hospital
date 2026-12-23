import { describe, expect, it } from 'vitest';

import type { Consultation } from '@/types/api';

import { settingsProblems } from './components/settings-fields';
import { prescriptionDefaults, prescriptionFormSchema } from './components/prescription-form-schema';
import {
  canEditPrescription,
  cancelRefundText,
  CONSULTATION_STATUS,
  consultationDisplay,
  eventLabel,
  formatBytes,
  holdCountdown,
  isOpenConsultation,
  refundLabel,
  startsInLabel,
} from './status';

const now = new Date('2026-12-11T10:00:00Z');
const refund = (status: NonNullable<Consultation['refund']>['status'], amount = 800) => ({
  amount,
  percent: 100,
  status,
  reason: 'x',
  requestedAt: now.toISOString(),
});

describe('refundLabel', () => {
  it('describes each refund state, and nothing when there is no money to return', () => {
    expect(refundLabel(undefined)).toBeNull();
    expect(refundLabel(refund('processed', 0))).toBeNull();
    expect(refundLabel(refund('processed'))).toMatch(/refunded$/);
    expect(refundLabel(refund('pending'))).toMatch(/being processed/);
    expect(refundLabel(refund('failed'))).toMatch(/being processed/); // the patient isn't told about retries
    expect(refundLabel(refund('manual'))).toMatch(/by the hospital/);
    expect(refundLabel(refund('none'))).toBeNull();
  });
});

describe('cancelRefundText', () => {
  const paid = { paymentStatus: 'paid' } as Consultation['appointment'];
  const c = (
    over: Partial<
      Pick<Consultation, 'status' | 'cancelRefundAmount' | 'cancelRefundPercent' | 'appointment'>
    >,
  ) => ({
    status: 'scheduled' as const,
    cancelRefundAmount: 800,
    cancelRefundPercent: 100,
    appointment: paid,
    ...over,
  });

  it('nothing to refund before payment or for a free consultation', () => {
    expect(cancelRefundText(c({ status: 'awaiting_payment' }))).toMatch(/Nothing has been paid/);
    expect(
      cancelRefundText(c({ appointment: { paymentStatus: 'waived' } as Consultation['appointment'] })),
    ).toMatch(/free/);
  });

  it('full, partial and no refund per the policy', () => {
    expect(cancelRefundText(c({}))).toMatch(/full refund/);
    expect(cancelRefundText(c({ cancelRefundAmount: 400, cancelRefundPercent: 50 }))).toMatch(
      /50% of the fee/,
    );
    expect(cancelRefundText(c({ cancelRefundAmount: 0, cancelRefundPercent: 0 }))).toMatch(/no refund/);
  });
});

describe('time labels', () => {
  it('startsInLabel counts down and up', () => {
    expect(startsInLabel('2026-12-11T11:05:00Z', now)).toBe('Starts in 1 h 5 min');
    expect(startsInLabel('2026-12-11T12:00:00Z', now)).toBe('Starts in 2 h');
    expect(startsInLabel('2026-12-11T10:03:00Z', now)).toBe('Starts in 3 min');
    expect(startsInLabel('2026-12-11T10:00:00Z', now)).toBe('Starting now');
    expect(startsInLabel('2026-12-11T09:56:00Z', now)).toBe('Slot time was 4 min ago');
  });

  it('holdCountdown shows mm:ss and stops at the deadline', () => {
    expect(holdCountdown('2026-12-11T10:04:59Z', now)).toBe('04:59');
    expect(holdCountdown('2026-12-11T10:00:00Z', now)).toBeNull();
    expect(holdCountdown('2026-12-11T09:59:00Z', now)).toBeNull();
    expect(holdCountdown(undefined, now)).toBeNull();
  });
});

describe('payment states', () => {
  const staff = { patient: { name: 'A', accountHolder: 'A' } };
  const label = (c: Partial<Consultation>) => consultationDisplay(c as Consultation).label;

  it('names an unpaid booking for each side, and the rest the same for both', () => {
    expect(label({ status: 'awaiting_payment', paymentState: 'pending' })).toBe('Draft · payment pending');
    expect(label({ status: 'awaiting_payment', paymentState: 'pending', ...staff })).toBe('Awaiting payment');
    for (const side of [{}, staff]) {
      expect(label({ status: 'awaiting_payment', paymentState: 'failed', ...side })).toBe('Payment failed');
      expect(label({ status: 'expired', paymentState: 'refunded', ...side })).toBe('Expired');
      expect(label({ status: 'scheduled', paymentState: 'paid', ...side })).toBe('Confirmed');
    }
  });

  it('tells the patient the time is up, and the hospital why', () => {
    expect(label({ status: 'expired', paymentState: 'expired' })).toBe('Time is up');
    expect(label({ status: 'expired', paymentState: 'failed' })).toBe('Time is up');
    expect(label({ status: 'expired', paymentState: 'expired', ...staff })).toBe('Expired');
    expect(label({ status: 'expired', paymentState: 'failed', ...staff })).toBe('Payment failed');
  });

  it('never says "booked" in the activity of an unpaid booking', () => {
    expect(eventLabel('payment_pending', 'pending')).toBe('Slot held, payment pending');
    expect(eventLabel('booked', 'pending')).toBe('Slot held, payment pending'); // logged by older versions
    expect(eventLabel('booked', 'waived')).toBe('Booked');
    expect(eventLabel('payment_failed', 'failed')).toBe('Payment failed');
  });
});

describe('statuses', () => {
  it('labels every status and splits open from finished', () => {
    expect(Object.keys(CONSULTATION_STATUS)).toHaveLength(9);
    expect(isOpenConsultation('doctor_unavailable')).toBe(true);
    expect(isOpenConsultation('waiting')).toBe(true);
    expect(isOpenConsultation('completed')).toBe(false);
    expect(isOpenConsultation('expired')).toBe(false);
  });

  it('prescription editable in the call and for 24 hours after it', () => {
    expect(canEditPrescription({ status: 'in_progress' }, now)).toBe(true);
    expect(canEditPrescription({ status: 'completed', completedAt: '2026-12-10T10:00:00Z' }, now)).toBe(true);
    expect(canEditPrescription({ status: 'completed', completedAt: '2026-12-10T09:59:00Z' }, now)).toBe(
      false,
    );
    expect(canEditPrescription({ status: 'scheduled' }, now)).toBe(false);
  });

  it('formatBytes', () => {
    expect(formatBytes(100)).toBe('1 KB');
    expect(formatBytes(300 * 1024)).toBe('300 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

describe('prescription form', () => {
  const valid = {
    diagnosis: 'Viral fever',
    complaints: '',
    medicines: [
      { name: 'Paracetamol', dosage: '500 mg', frequency: '1-0-1', duration: '3 days', instructions: '' },
    ],
    tests: [],
    advice: '',
    followUpDate: '',
  };

  it("drops empty optional text so it isn't sent", () => {
    const out = prescriptionFormSchema.parse(valid);
    expect(out.complaints).toBeUndefined();
    expect(out.followUpDate).toBeUndefined();
    expect(out.medicines[0]!.instructions).toBeUndefined();
  });

  it('needs a diagnosis and every medicine field', () => {
    const r = prescriptionFormSchema.safeParse({
      ...valid,
      diagnosis: ' ',
      medicines: [{ ...valid.medicines[0], dosage: '' }],
    });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['diagnosis', 'medicines.0.dosage']));
  });

  it('starts from the saved prescription, or from the symptoms', () => {
    expect(prescriptionDefaults(undefined, 'Cough').complaints).toBe('Cough');
    const saved = {
      diagnosis: 'Flu',
      medicines: [],
      tests: [{ name: 'CBC' }],
      followUpDate: '2026-12-20T00:00:00.000Z',
    };
    const values = prescriptionDefaults(
      saved as unknown as Parameters<typeof prescriptionDefaults>[0],
      'Cough',
    );
    expect(values).toMatchObject({
      diagnosis: 'Flu',
      tests: [{ name: 'CBC', instructions: '' }],
      followUpDate: '2026-12-20',
    });
  });
});

describe('policy settings form', () => {
  const ok = {
    minNoticeMinutes: 30,
    paymentHoldMinutes: 15,
    reminderMinutesBefore: 30,
    joinOpensMinutesBefore: 10,
    graceMinutes: 15,
    fullRefundHoursBefore: 24,
    lateCancelRefundPercent: 50,
    missedRefundPercent: 0,
  };
  it('accepts the defaults and flags out-of-range or empty values', () => {
    expect(settingsProblems(ok)).toEqual([]);
    expect(
      settingsProblems({ ...ok, paymentHoldMinutes: 2, lateCancelRefundPercent: 120, graceMinutes: NaN }).map(
        (p) => p.key,
      ),
    ).toEqual(['paymentHoldMinutes', 'graceMinutes', 'lateCancelRefundPercent']);
  });
});
