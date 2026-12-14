import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { hospitalToday } from './hospital-date';
import {
  birthDate,
  dateText,
  emailAddress,
  orEmpty,
  personName,
  phoneNumber,
  pincodeText,
  requiredNumber,
  titleText,
} from './schemas';

const ok = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;
const message = (schema: z.ZodType, value: unknown) => schema.safeParse(value).error?.issues[0]?.message;

describe('shared form rules', () => {
  it('checks phone numbers by their digits', () => {
    expect(ok(phoneNumber, '+91 98765-43210')).toBe(true);
    for (const bad of ['-------', '12345', '98765abcde', '1234567890123456'])
      expect(ok(phoneNumber, bad), bad).toBe(false);
    expect(message(phoneNumber, '')).toBe('Phone number is required');
  });

  it('accepts only real dates', () => {
    expect(ok(dateText, '2026-02-28')).toBe(true);
    expect(ok(dateText, '2026-02-30')).toBe(false);
    expect(ok(birthDate, hospitalToday())).toBe(true);
    expect(ok(birthDate, '2999-01-01')).toBe(false);
  });

  it('checks names, titles, emails and PIN codes', () => {
    expect(ok(personName, "Asha D'Souza")).toBe(true);
    expect(ok(personName, 'Asha 2')).toBe(false);
    expect(ok(titleText(2, 20), '1234')).toBe(false);
    expect(emailAddress.parse('  a@example.com ')).toBe('a@example.com');
    expect(ok(pincodeText, '012345')).toBe(false);
  });

  it('lets an optional field be empty, but checks what is typed', () => {
    expect(orEmpty(phoneNumber).parse('  ')).toBe('');
    expect(message(orEmpty(phoneNumber), 'abc')).toBe('Enter a valid phone number');
  });

  it('tells an empty number apart from one out of range', () => {
    expect(message(requiredNumber(5, 120), Number.NaN)).toBe('Required');
    expect(message(requiredNumber(5, 120), 2)).toBe('Must be at least 5');
    expect(message(requiredNumber(5, 120), 500)).toBe('Must be at most 120');
    expect(message(requiredNumber(5, 120), 7.5)).toBe('Whole numbers only');
  });

  it('words default messages plainly', () => {
    expect(message(z.string().max(5), 'abcdefg')).toBe('At most 5 characters');
    expect(message(z.number().min(5), 1)).toBe('Must be at least 5');
  });
});
