import { describe, expect, it } from 'vitest';

import { withoutTest } from '../../src/modules/lab-orders/lab-order.pricing.js';

describe('taking one test off an order', () => {
  it('takes off the price, or the price less its share of the discount', () => {
    expect(withoutTest({ subtotal: 1000, discount: 0 }, 600)).toEqual({
      subtotal: 400,
      discount: 0,
      total: 400,
      off: 600,
    });
    expect(withoutTest({ subtotal: 1000, discount: 100 }, 600)).toEqual({
      subtotal: 400,
      discount: 40,
      total: 360,
      off: 540,
    });
  });

  it('copes with free tests and discounts larger than what is left', () => {
    expect(withoutTest({ subtotal: 500, discount: 500 }, 200)).toMatchObject({ total: 0, off: 0 });
    expect(withoutTest({ subtotal: 500, discount: 0 }, 0)).toMatchObject({ total: 500, off: 0 });
    expect(withoutTest({ subtotal: 0, discount: 0 }, 0)).toMatchObject({ total: 0, off: 0 });
  });

  it('whatever the prices, discount and order: the bill never grows and the refunds add up to it', () => {
    let seed = 7;
    const next = (max: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % (max + 1);
    };
    for (let round = 0; round < 2000; round++) {
      const prices = Array.from({ length: 1 + next(5) }, () => next(900));
      const all = prices.reduce((sum, p) => sum + p, 0);
      const paid = all - next(all);
      let order = { subtotal: all, discount: all - paid };
      let refunded = 0;
      for (const price of prices) {
        const after = withoutTest(order, price);
        expect(after.off).toBeGreaterThanOrEqual(0);
        expect(after.off).toBeLessThanOrEqual(price);
        expect(after.discount).toBeGreaterThanOrEqual(0);
        expect(after.total).toBeGreaterThanOrEqual(0);
        refunded += after.off;
        order = after;
      }
      expect(refunded).toBe(paid);
    }
  });
});
