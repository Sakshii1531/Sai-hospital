import { describe, expect, it } from 'vitest';

import { sharedSlots } from './any-doctor';
import { changeService, emptyDraft, leadFrom, loadDraft, storeDraft, type BookingDraft } from './draft';
import { indianMobile, patientSchema, withAge, withBirthDate, type PatientFields } from './intake';
import { whoIsIt } from './person';
import { serviceProblems } from './service';

const TODAY = '2026-12-18';
const patient: PatientFields = {
  name: 'Asha Rao',
  fatherName: 'Mohan Rao',
  age: '30',
  dateOfBirth: '1996--',
  phone: '98765 43210',
  address: '12 MG Road, Pune',
  illness: 'Fever for 3 days',
};

describe('age and date of birth', () => {
  it('works the age out from a full date of birth', () => {
    expect(withBirthDate('1990-12-18', TODAY)).toEqual({ dateOfBirth: '1990-12-18', age: '36' });
    expect(withBirthDate('1990-12-19', TODAY)).toEqual({ dateOfBirth: '1990-12-19', age: '35' });
  });
  it('leaves the age alone while the date is incomplete or in the future', () => {
    expect(withBirthDate('1990-05-', TODAY)).toEqual({ dateOfBirth: '1990-05-' });
    expect(withBirthDate('2026-12-31', TODAY)).toEqual({ dateOfBirth: '2026-12-31' });
  });
  it('fills in the year of birth from an age, and keeps a full date that agrees', () => {
    expect(withAge('30', '', TODAY)).toEqual({ age: '30', dateOfBirth: '1996--' });
    expect(withAge('36', '1990-12-18', TODAY)).toEqual({ age: '36', dateOfBirth: '1990-12-18' });
    expect(withAge('40', '1990-12-18', TODAY)).toEqual({ age: '40', dateOfBirth: '1986--' });
    expect(withAge('3a0y', '', TODAY).age).toBe('30');
    expect(withAge('', '1990-12-18', TODAY)).toEqual({ age: '', dateOfBirth: '' });
  });
  it('takes an age alone, without sending a made-up date of birth', () => {
    const parsed = patientSchema.parse(patient);
    expect(parsed).toMatchObject({ age: 30, name: 'Asha Rao' });
    expect(parsed).not.toHaveProperty('dateOfBirth');
    expect(patientSchema.parse({ ...patient, dateOfBirth: '1996-01-02' }).dateOfBirth).toBe('1996-01-02');
  });
  it('asks for what is missing or impossible', () => {
    const messages = (patch: Partial<PatientFields>) =>
      Object.fromEntries(
        (patientSchema.safeParse({ ...patient, ...patch }).error?.issues ?? []).map((i) => [
          i.path.join('.'),
          i.message,
        ]),
      );
    expect(messages({ age: '' })).toEqual({ age: 'Enter the age, or the date of birth' });
    expect(messages({ age: '200' })).toEqual({ age: 'Enter a real age' });
    expect(messages({ dateOfBirth: '2999-01-01' })).toEqual({
      dateOfBirth: 'Date of birth cannot be in the future',
    });
    expect(Object.keys(messages({ fatherName: '', phone: '12', address: 'x', illness: '' }))).toEqual([
      'fatherName',
      'phone',
      'address',
      'illness',
    ]);
  });
});

it('finds the Indian mobile in a contact number', () => {
  expect(indianMobile('+91 98765-43210')).toBe('9876543210');
  expect(indianMobile('09876543210')).toBe('9876543210');
  expect(indianMobile('020 2612 3456')).toBe('');
});

describe('what the hospital sees of an unfinished booking', () => {
  const draft = (patch: Partial<BookingDraft> = {}): BookingDraft => ({
    ...emptyDraft(),
    patient,
    ...patch,
  });

  it('nothing until there is a name and a number to call', () => {
    expect(leadFrom(draft({ patient: { ...patient, phone: '98' } }), 'b1')).toBeNull();
    expect(leadFrom(draft({ patient: { ...patient, name: '' } }), 'b1')).toBeNull();
  });
  it('leaves out half-typed values instead of losing the rest', () => {
    const lead = leadFrom(
      draft({ patient: { ...patient, age: '', address: '', dateOfBirth: '1990-05-' } }),
      'b1',
    );
    expect(lead).toMatchObject({ name: 'Asha Rao', phone: '98765 43210', step: 'details' });
    for (const key of ['age', 'address', 'dateOfBirth', 'branchId', 'date'])
      expect(lead).not.toHaveProperty(key);
  });
  it('carries only what belongs to the chosen service', () => {
    const lead = leadFrom(
      draft({
        step: 3,
        service: 'home_sample',
        doctorId: 'd1',
        tests: [{ id: 't1', name: 'CBC', price: 400, isPackage: false }],
        collectAt: { ...emptyDraft().collectAt, pincode: '411001' },
        date: '2026-12-20',
        time: '07:00',
      }),
      'b1',
    );
    expect(lead).toMatchObject({
      step: 'membership',
      serviceType: 'home_sample',
      testIds: ['t1'],
      pincode: '411001',
      date: '2026-12-20',
      time: '07:00',
    });
    expect(lead).not.toHaveProperty('doctorId');
    expect(lead).not.toHaveProperty('branchId');
  });
});

describe('the draft', () => {
  const open = (query: string, state?: unknown) => loadDraft(new URLSearchParams(query), state);

  it('is kept for the tab, and a link changes it only once', () => {
    sessionStorage.clear();
    const first = open('doctorId=d1&departmentId=x&branchId=b1');
    expect(first).toMatchObject({
      service: 'doctor',
      doctorId: 'd1',
      departmentIds: ['x'],
      branchId: 'b1',
      step: 0,
    });
    storeDraft({ ...first, patient, step: 1, doctorId: 'd2' });
    // A reload of the same link keeps the patient's own choice.
    expect(open('doctorId=d1&departmentId=x&branchId=b1')).toMatchObject({ doctorId: 'd2', step: 1 });
    // Another link: its choice, with the details already typed.
    const online = open('type=online');
    expect(online).toMatchObject({ service: 'video', doctorId: '', step: 0, patient });
    expect(online.sessionId).toBe(first.sessionId);
  });
  it('moves a day that has passed to today', () => {
    storeDraft({ ...emptyDraft(), date: '2020-01-01', time: '10:00' });
    expect(open('')).toMatchObject({ time: '' });
    expect(open('').date > '2020-01-01').toBe(true);
    sessionStorage.clear();
  });
  it('drops picks that mean nothing for the next service', () => {
    const d = { ...emptyDraft(), service: 'doctor' as const, departmentIds: ['x'], doctorId: 'd1' };
    expect(changeService(d, 'hospital')).not.toHaveProperty('departmentIds');
    expect(changeService(d, 'hospital')).toMatchObject({ doctorId: '', time: '' });
    expect(changeService(d, 'lab_test')).toMatchObject({ departmentIds: [], branchId: '' });
  });
});

it('asks only for what each service needs', () => {
  const d = emptyDraft();
  expect(Object.keys(serviceProblems(d))).toEqual(['service']);
  expect(Object.keys(serviceProblems({ ...d, service: 'video' }))).toEqual(['doctor']);
  expect(Object.keys(serviceProblems({ ...d, service: 'hospital' }))).toEqual(['department']);
  expect(Object.keys(serviceProblems({ ...d, service: 'lab_test' }))).toEqual(['tests']);
  const home = {
    ...d,
    service: 'home_sample' as const,
    gender: 'female' as const,
    tests: [{ id: 't1', name: 'CBC', price: 400, isPackage: false }],
    collectAt: { pincode: '411001', houseNo: '4B', street: 'MG Road', locality: 'Camp', city: 'Pune' },
  };
  expect(serviceProblems(home, true)).toEqual({});
  expect(serviceProblems(home, false).pincode).toMatch(/don't collect/);
  expect(serviceProblems(home).pincode).toMatch(/Checking/);
});

it('gives each time of a speciality to one free doctor, the lowest fee first', () => {
  const doctors = [
    { id: 'a', consultationFee: 800 },
    { id: 'b', consultationFee: 500 },
  ];
  const slots: Record<string, Array<{ time: string; available: boolean }>> = {
    a: [
      { time: '10:00', available: true },
      { time: '10:30', available: true },
    ],
    b: [
      { time: '10:00', available: true },
      { time: '10:30', available: false },
      { time: '09:00', available: false },
    ],
  };
  expect(sharedSlots(doctors, (id) => slots[id]!)).toEqual([
    { time: '09:00', available: false },
    { time: '10:00', available: true, doctorId: 'b' },
    { time: '10:30', available: true, doctorId: 'a' },
  ]);
});

describe('who a booking is for', () => {
  const member = { id: 'm1', name: 'Aarav Rao', relation: 'child' } as never;
  const who = (name: string, relation: BookingDraft['relation'] = '') =>
    whoIsIt({ patient: { ...patient, name }, relation }, 'Asha Rao', [member]);
  it('reads it off the name when it can, and asks otherwise', () => {
    expect(who('asha  rao').kind).toBe('self');
    expect(who('Aarav Rao')).toEqual({ kind: 'member', member });
    expect(who('Leela Rao').kind).toBe('unknown');
    expect(who('Leela Rao', 'parent')).toEqual({ kind: 'new', relation: 'parent' });
    expect(who('A. Rao', 'self').kind).toBe('self');
  });
});
