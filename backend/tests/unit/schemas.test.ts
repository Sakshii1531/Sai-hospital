import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  birthDateSchema,
  dateOnlySchema,
  emailSchema,
  personNameSchema,
  phoneSchema,
  titleSchema,
} from '../../src/core/http/schemas.js';
import { hospitalToday } from '../../src/core/time/hospital-time.js';
import { listPaymentsQuerySchema } from '../../src/modules/payments/payment.validators.js';

const ok = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;
const message = (schema: z.ZodType, value: unknown) => schema.safeParse(value).error?.issues[0]?.message;

describe('shared request schemas', () => {
  it('accepts only dates that exist', () => {
    expect(ok(dateOnlySchema, '2028-02-29')).toBe(true);
    for (const bad of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '09-12-2026', ''])
      expect(ok(dateOnlySchema, bad), bad).toBe(false);
  });

  it('accepts a birth date from 1900 up to today in hospital time', () => {
    expect(ok(birthDateSchema, hospitalToday())).toBe(true);
    expect(message(birthDateSchema, '2999-01-01')).toBe('Date of birth cannot be in the future');
    expect(ok(birthDateSchema, '1899-12-31')).toBe(false);
  });

  it('counts the digits of a phone number, not its separators', () => {
    for (const good of ['+91 98765 43210', '98765-43210', '020 1234567'])
      expect(ok(phoneSchema, good), good).toBe(true);
    for (const bad of ['-------', '12 34 - - -', '98765abcde', '12345678901234567'])
      expect(ok(phoneSchema, bad), bad).toBe(false);
  });

  it('checks names, titles and emails', () => {
    for (const good of ["Asha D'Souza", 'आशा राव', 'Dr. A-B Rao'])
      expect(ok(personNameSchema, good), good).toBe(true);
    for (const bad of ['A', 'Asha1', '  ', '<b>Asha</b>']) expect(ok(personNameSchema, bad), bad).toBe(false);
    expect(ok(titleSchema(2, 20), 'Ward 12')).toBe(true);
    expect(ok(titleSchema(2, 20), '1234')).toBe(false);
    expect(ok(emailSchema, `${'a'.repeat(250)}@example.com`)).toBe(false);
  });

  it('refuses a payment list whose range ends before it starts', () => {
    expect(ok(listPaymentsQuerySchema, { from: '2026-01-01', to: '2026-01-01' })).toBe(true);
    expect(ok(listPaymentsQuerySchema, { from: '2026-01-02', to: '2026-01-01' })).toBe(false);
  });

  it('words default messages plainly', () => {
    expect(message(z.string(), undefined)).toBe('Required');
    expect(message(z.string().min(1), '')).toBe('Required');
    expect(message(z.string().min(3), 'a')).toBe('At least 3 characters');
    expect(message(z.string().max(1), 'ab')).toBe('At most 1 character');
    expect(message(z.number().int(), 1.5)).toBe('Enter a whole number');
    expect(message(z.number().min(5), 1)).toBe('Must be at least 5');
    expect(message(z.enum(['a', 'b']), 'c')).toBe('Choose one of the listed options');
    expect(message(z.string().min(3, 'Own wording'), 'a')).toBe('Own wording');
  });
});
