import { describe, expect, it } from 'vitest';

import { amountInWords } from '../../src/modules/payments/payment.receipt.js';
import { financialYear } from '../../src/modules/payments/payment.service.js';

describe('invoice helpers', () => {
  it('writes amounts in words, Indian style', () => {
    expect(amountInWords(500)).toBe('Five Hundred');
    expect(amountInWords(1250)).toBe('One Thousand Two Hundred Fifty');
    expect(amountInWords(115)).toBe('One Hundred Fifteen');
    expect(amountInWords(250_000)).toBe('Two Lakh Fifty Thousand');
    expect(amountInWords(12_000_000)).toBe('One Crore Twenty Lakh');
  });

  it('numbers invoices by financial year (April to March)', () => {
    expect(financialYear('2026-12-09')).toBe('26-27');
    expect(financialYear('2027-03-31')).toBe('26-27');
    expect(financialYear('2027-04-01')).toBe('27-28');
    expect(financialYear('2099-06-01')).toBe('99-00');
  });
});
