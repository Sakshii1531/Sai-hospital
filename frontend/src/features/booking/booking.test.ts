import { describe, expect, it } from 'vitest';

import { sharedSlots } from './any-doctor';
import { firstWorkDay } from '@/features/appointments';

import {
  addOnAtHome,
  addOnCollectedAtHome,
  addOnDate,
  addOnKind,
  changeService,
  chosenAddOn,
  emptyAddOn,
  emptyDraft,
  leadFrom,
  loadDraft,
  storeDraft,
  type BookingDraft,
} from './draft';
import {
  indianMobile,
  mobileInput,
  nameInput,
  patientSchema,
  sentenceInput,
  withAge,
  withBirthDate,
  type PatientFields,
} from './intake';
import { whoIsIt } from './person';
import { addOnProblems, serviceProblems } from './service';

const test = { id: 't1', name: 'CBC', price: 300, isPackage: false };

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

it('tidies names, text and the mobile number as they are typed', () => {
  expect(nameInput('dipesh kumar')).toBe('Dipesh Kumar');
  expect(nameInput("  anna-marie d'souza")).toBe("Anna-Marie D'Souza");
  expect(nameInput('McDonald  r.k.')).toBe('McDonald R.K.');
  expect(nameInput('ravi2@#')).toBe('Ravi');
  expect(sentenceInput('  fever for 3 days')).toBe('Fever for 3 days');
  expect(mobileInput('98765 43210')).toBe('9876543210');
  expect(mobileInput('+91 98765 43210')).toBe('9876543210');
  expect(mobileInput('98765432109')).toBe('9876543210');
  // Typed one key at a time, +91 included: never a different ten-digit number on the way out.
  const typed = [...'+919000418833'].reduce((shown, key) => mobileInput(shown + key), '');
  expect(typed).toBe('9000418833');
});

it('takes only a 10-digit Indian mobile, and saves the details tidied', () => {
  const base = {
    name: 'dipesh',
    fatherName: 'ram lal',
    age: '30',
    dateOfBirth: '',
    phone: '+91 98765 43210',
    address: 'flat 2, mg road',
    illness: 'fever',
  };
  expect(patientSchema.parse(base)).toMatchObject({
    name: 'Dipesh',
    fatherName: 'Ram Lal',
    phone: '9876543210',
    address: 'Flat 2, mg road',
    illness: 'Fever',
  });
  for (const phone of ['12345', '5876543210', '020 2612 3456'])
    expect(patientSchema.safeParse({ ...base, phone }).error?.issues[0]?.path).toEqual(['phone']);
  expect(patientSchema.safeParse({ ...base, address: '12345' }).success).toBe(false);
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
    expect(lead).toMatchObject({ name: 'Asha Rao', phone: '9876543210', step: 'details' });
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
    // Another way to see a doctor keeps the speciality; only the hospital keeps the branch.
    expect(changeService(d, 'home_visit')).not.toHaveProperty('departmentIds');
    expect(changeService(d, 'home_visit')).toMatchObject({ branchId: '', doctorId: '', addOn: emptyAddOn() });
    expect(changeService(d, 'video')).not.toHaveProperty('departmentIds');
  });
  it('books again from a booking whose time to pay ran out: its details, at the date and time', () => {
    sessionStorage.clear();
    storeDraft({ ...emptyDraft(), patient: { ...patient, name: 'Someone Else' }, step: 1 });
    const link = 'branchId=b1&departmentId=x&doctorId=d1';
    const intake = {
      name: 'Dipesh Gurjar',
      fatherName: 'Ramesh Gurjar',
      age: 30,
      dateOfBirth: '1996-04-02',
      phone: '+91 82092 24481',
      address: '12 MG Road, Pune',
      illness: 'Lack of sleep',
    };
    const again = open(link, { again: { id: 'a1', intake } });
    expect(again).toMatchObject({
      step: 2,
      againOf: 'a1',
      prefilled: true,
      service: 'doctor',
      doctorId: 'd1',
      branchId: 'b1',
      departmentIds: ['x'],
      time: '',
      addOn: emptyAddOn(),
      patient: { ...intake, age: '30', phone: '8209224481' },
    });
    // Taken in once: a reload keeps what was changed since.
    storeDraft({ ...again, time: '10:00' });
    expect(open(link, { again: { id: 'a1', intake } })).toMatchObject({ time: '10:00' });
    sessionStorage.clear();
  });
  it('opens on a doctor home visit from its old link', () => {
    sessionStorage.clear();
    expect(open('type=home')).toMatchObject({ service: 'home_visit', step: 0 });
    expect(open('service=home_visit&departmentId=x')).toMatchObject({
      service: 'home_visit',
      departmentIds: ['x'],
    });
    sessionStorage.clear();
  });
});

describe('a doctor home visit', () => {
  const collectAt = {
    houseNo: '12',
    street: 'MG Road',
    locality: 'Koregaon Park',
    city: 'Pune',
    pincode: '411001',
  };
  const visit = { ...emptyDraft(), service: 'home_visit' as const, collectAt, doctorId: 'd1' };

  it('needs a PIN code our doctors visit, the address and a doctor', () => {
    expect(serviceProblems(visit, undefined, true)).toEqual({});
    expect(serviceProblems(visit, undefined, false).pincode).toMatch(/don't make home visits/);
    expect(serviceProblems(visit).pincode).toMatch(/Checking/);
    expect(Object.keys(serviceProblems({ ...visit, doctorId: '' }, undefined, true))).toEqual(['doctor']);
    const noStreet = { ...visit, collectAt: { ...collectAt, street: '' } };
    expect(Object.keys(serviceProblems(noStreet, undefined, true))).toEqual(['street']);
    // No gender needed for a doctor (a sample collection asks for it).
    expect(serviceProblems(visit, undefined, true)).not.toHaveProperty('gender');
  });

  it('takes lab tests or a home collection with it, each PIN code checked on its own', () => {
    expect(addOnKind('home_visit')).toBe('lab');
    const withCollection: BookingDraft = {
      ...visit,
      gender: 'female',
      addOn: { ...emptyAddOn(), wanted: true, where: 'home', tests: [test] },
    };
    expect(addOnProblems(withCollection, true)).toEqual({});
    // The doctors visit, our technicians don't: said of the collection, not of the address.
    const only = addOnProblems(withCollection, false);
    expect(only).not.toHaveProperty('pincode');
    expect(only.addOnPincode).toMatch(/hospital lab/);
    expect(addOnProblems({ ...withCollection, gender: '' }, true)).toHaveProperty('gender');
    // Yes, but nothing chosen: a clear prompt.
    expect(
      addOnProblems({ ...withCollection, addOn: { ...withCollection.addOn, tests: [] } }, true).addOnTests,
    ).toMatch(/answer No/);
  });

  it('tells the hospital the PIN code of an unfinished one', () => {
    const lead = leadFrom({ ...visit, patient }, '');
    expect(lead).toMatchObject({ serviceType: 'home_visit', pincode: '411001', doctorId: 'd1' });
    expect(lead).not.toHaveProperty('branchId');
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

describe('a second service added to the first', () => {
  it('offers lab tests with a doctor, and a doctor with lab tests', () => {
    expect(['doctor', 'video', 'hospital'].map((s) => addOnKind(s as BookingDraft['service']))).toEqual([
      'lab',
      'lab',
      'lab',
    ]);
    expect(addOnKind('lab_test')).toBe('doctor');
    expect(addOnKind('home_sample')).toBe('doctor');
    expect(addOnKind('')).toBeNull();
  });

  it('is No by default, so one service books as before', () => {
    const draft = { ...emptyDraft(), service: 'doctor' as const, doctorId: 'd1' };
    expect(draft.addOn.wanted).toBe(false);
    expect(chosenAddOn(draft)).toBeNull();
    expect(addOnProblems(draft)).toEqual({});
  });

  it('asks for what the added service needs once the answer is Yes', () => {
    const lab = { ...emptyDraft(), service: 'video' as const, addOn: { ...emptyAddOn(), wanted: true } };
    expect(addOnProblems(lab)).toHaveProperty('addOnTests');
    expect(addOnProblems({ ...lab, addOn: { ...lab.addOn, tests: [test] } })).toEqual({});

    const doctor = {
      ...emptyDraft(),
      service: 'home_sample' as const,
      addOn: { ...emptyAddOn(), wanted: true },
    };
    expect(addOnProblems(doctor)).toHaveProperty('addOnDoctor');
    expect(addOnProblems({ ...doctor, addOn: { ...doctor.addOn, doctorId: 'd1' } })).toEqual({});
  });

  it('takes the lab tests on the first service’s day unless another is picked', () => {
    const draft = { ...emptyDraft(), date: '2026-12-20', addOn: { ...emptyAddOn(), wanted: true } };
    expect(addOnDate(draft)).toBe('2026-12-20');
    expect(addOnDate({ ...draft, addOn: { ...draft.addOn, date: '2026-12-22' } })).toBe('2026-12-22');
  });

  it('sends the added doctor home only with a home collection, when asked', () => {
    const addOn = { ...emptyAddOn(), wanted: true, where: 'home' as const };
    expect(addOnAtHome({ service: 'home_sample', addOn })).toBe(true);
    expect(addOnAtHome({ service: 'lab_test', addOn })).toBe(false);
    expect(addOnAtHome({ service: 'home_sample', addOn: { ...addOn, where: 'hospital' } })).toBe(false);
    expect(addOnAtHome({ service: 'home_sample', addOn: { ...addOn, wanted: false } })).toBe(false);
  });

  it('collects the added tests at home when asked, and then needs the address', () => {
    const addOn = { ...emptyAddOn(), wanted: true, where: 'home' as const, tests: [test] };
    const draft = { ...emptyDraft(), service: 'doctor' as const, doctorId: 'd1', addOn };
    expect(addOnCollectedAtHome(draft)).toBe(true);
    expect(addOnCollectedAtHome({ ...draft, addOn: { ...addOn, where: 'hospital' } })).toBe(false);
    expect(addOnCollectedAtHome({ ...draft, addOn: { ...addOn, wanted: false } })).toBe(false);
    // At the hospital lab: only the tests.
    expect(addOnProblems({ ...draft, addOn: { ...addOn, where: 'hospital' } })).toEqual({});

    expect(Object.keys(addOnProblems(draft))).toEqual(expect.arrayContaining(['pincode', 'gender']));
    const collectAt = {
      houseNo: '12',
      street: 'MG Road',
      locality: 'Indiranagar',
      city: 'Bengaluru',
      pincode: '560038',
    };
    const filled = { ...draft, collectAt, gender: 'female' as const };
    expect(addOnProblems(filled, false)).toHaveProperty('pincode');
    expect(addOnProblems(filled, true)).toEqual({});
  });

  it("moves a doctor's day off to their next working day", () => {
    // 2026-12-20 is a Sunday.
    expect(firstWorkDay('2026-12-20', [1, 3])).toBe('2026-12-21');
    expect(firstWorkDay('2026-12-22', [1, 3])).toBe('2026-12-23');
    expect(firstWorkDay('2026-12-21', [1, 3])).toBe('2026-12-21');
    expect(firstWorkDay('2026-12-20', [])).toBe('2026-12-20');
  });

  it('is dropped when the service changes', () => {
    const draft: BookingDraft = {
      ...emptyDraft(),
      service: 'doctor',
      addOn: { ...emptyAddOn(), wanted: true, tests: [test] },
    };
    expect(changeService(draft, 'lab_test').addOn).toEqual(emptyAddOn());
  });
});
