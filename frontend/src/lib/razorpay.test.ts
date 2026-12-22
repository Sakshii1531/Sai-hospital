import { afterEach, describe, expect, it } from 'vitest';

import { CheckoutDismissed, openRazorpayCheckout, type CheckoutSuccess } from './razorpay';

/** A stand-in for Razorpay Checkout that the test drives: fail an attempt, succeed, or close it. */
function fakeCheckout() {
  const ctl = {} as {
    succeed: (r: CheckoutSuccess) => void;
    fail: (description?: string) => void;
    close: () => void;
  };
  window.Razorpay = class {
    constructor(options: Record<string, unknown>) {
      ctl.succeed = options.handler as (r: CheckoutSuccess) => void;
      ctl.close = (options.modal as { ondismiss: () => void }).ondismiss;
    }
    on(_event: string, handler: (r: { error: { description?: string } }) => void) {
      ctl.fail = (description) => handler({ error: { description } });
    }
    open() {}
  };
  return ctl;
}

const options = {
  keyId: 'rzp_test',
  orderId: 'order_1',
  amountPaise: 50000,
  description: 'Visit',
  prefill: { name: 'A' },
};
const success = { razorpay_payment_id: 'pay_1', razorpay_order_id: 'order_1', razorpay_signature: 'sig' };

describe('openRazorpayCheckout', () => {
  afterEach(() => {
    delete window.Razorpay;
  });

  it('resolves when a retry succeeds after a failed attempt in the same window', async () => {
    const checkout = fakeCheckout();
    const result = openRazorpayCheckout(options);
    await Promise.resolve();
    checkout.fail('Card declined');
    checkout.succeed(success);
    await expect(result).resolves.toEqual(success);
  });

  it('reports the last failure once the window is closed', async () => {
    const checkout = fakeCheckout();
    const result = openRazorpayCheckout(options);
    await Promise.resolve();
    checkout.fail('Card declined');
    checkout.close();
    await expect(result).rejects.toThrow('Card declined');
  });

  it('treats closing without trying as dismissed', async () => {
    const checkout = fakeCheckout();
    const result = openRazorpayCheckout(options);
    await Promise.resolve();
    checkout.close();
    await expect(result).rejects.toBeInstanceOf(CheckoutDismissed);
  });
});
