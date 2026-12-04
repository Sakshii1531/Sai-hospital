import { describe, expect, it } from 'vitest';

import { doctorFormSchema } from './components/doctor-form-schema';
import { workingDays } from './schedule';

const valid = {
  name: 'Dr. Asha Rao',
  email: '',
  phone: '',
  branchId: 'b1',
  departmentId: 'd1',
  qualification: 'MBBS, MD',
  specialization: '',
  experienceYears: 10,
  consultationFee: 600,
  slotMinutes: 15,
  schedule: [{ day: 1, start: '09:00', end: '13:00' }],
  bio: '',
};

describe('doctorFormSchema', () => {
  it('drops empty optional fields from the request', () => {
    const parsed = doctorFormSchema.parse(valid);
    expect(parsed.email).toBeUndefined();
    expect(parsed.bio).toBeUndefined();
  });

  it('rejects hours that end before they start', () => {
    const result = doctorFormSchema.safeParse({
      ...valid,
      schedule: [{ day: 1, start: '13:00', end: '09:00' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects overlapping hours on the same day but allows split shifts', () => {
    const overlap = doctorFormSchema.safeParse({
      ...valid,
      schedule: [
        { day: 1, start: '09:00', end: '13:00' },
        { day: 1, start: '12:00', end: '15:00' },
      ],
    });
    expect(overlap.success).toBe(false);

    const split = doctorFormSchema.safeParse({
      ...valid,
      schedule: [
        { day: 1, start: '09:00', end: '13:00' },
        { day: 1, start: '17:00', end: '20:00' },
      ],
    });
    expect(split.success).toBe(true);
  });
});

describe('workingDays', () => {
  it('lists unique days starting from Monday', () => {
    expect(
      workingDays([
        { day: 0, start: '09:00', end: '10:00' },
        { day: 3, start: '09:00', end: '10:00' },
        { day: 1, start: '09:00', end: '10:00' },
        { day: 1, start: '17:00', end: '18:00' },
      ]),
    ).toBe('Mon, Wed, Sun');
  });
});
