import { describe, expect, it } from 'vitest';

import {
  amountInWords,
  renderReceiptPdf,
  type InvoiceContext,
} from '../../src/modules/payments/payment.receipt.js';
import { financialYear } from '../../src/modules/payments/payment.service.js';
import type { PaymentDto } from '../../src/modules/payments/payment.validators.js';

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

  it('fits a usual bill on one page and continues a long one on more', async () => {
    const payment: PaymentDto = {
      id: 'x',
      receiptNo: 'INV/26-27/0009',
      patient: { id: 'p', name: 'Dipesh', email: '' },
      purpose: 'lab_order',
      referenceId: 'r',
      description: 'Lab tests',
      amount: 850,
      method: 'cash',
      status: 'paid',
      createdAt: '2026-12-14T06:37:00.000Z',
    };
    const bill = (count: number): InvoiceContext => ({
      hospitalName: 'Sai Hospital',
      lines: ['12 MG Road, Pune'],
      billTo: { name: 'Dipesh' },
      facts: [],
      items: Array.from({ length: count }, (_, i) => ({
        description: `Test ${i + 1}`,
        detail: 'Pathology',
        amount: 10,
      })),
      adjustments: [],
    });
    const pages = async (count: number) =>
      (await renderReceiptPdf(payment, bill(count))).toString('latin1').match(/\/Type \/Page\b/g)?.length;
    expect(await pages(2)).toBe(1);
    expect(await pages(30)).toBe(3);
  });
});
