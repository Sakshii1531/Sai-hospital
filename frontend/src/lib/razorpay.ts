/**
 * Razorpay Checkout (UPI, cards, netbanking, wallets) in a popup over our page.
 * The script loads on first use only. Docs: https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/
 */

const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

export interface CheckoutSuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: (response: { error: { description?: string } }) => void): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let loading: Promise<void> | undefined;

function loadScript() {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = undefined;
      reject(new Error('Could not load the payment window. Check your connection and try again.'));
    };
    document.body.appendChild(script);
  });
  return loading;
}

/** Thrown when the patient closes the payment window: not an error worth showing. */
export class CheckoutDismissed extends Error {
  constructor() {
    super('Payment cancelled');
    this.name = 'CheckoutDismissed';
  }
}

export async function openRazorpayCheckout(options: {
  keyId: string;
  orderId: string;
  amountPaise: number;
  description: string;
  /** Shown filled in on Checkout; `contact` is the mobile as "+919876543210". */
  prefill: { name: string; email?: string; contact?: string };
}): Promise<CheckoutSuccess> {
  await loadScript();
  return new Promise((resolve, reject) => {
    // A failed attempt leaves Checkout open so the patient can try again, maybe with another
    // method: only closing the window ends it. Then the last failure, if any, is what to show.
    let failure: string | undefined;
    const checkout = new window.Razorpay!({
      key: options.keyId,
      order_id: options.orderId,
      amount: options.amountPaise,
      currency: 'INR',
      name: 'Sai Hospital',
      description: options.description,
      prefill: options.prefill,
      theme: { color: '#0E7490' },
      handler: (response: CheckoutSuccess) => resolve(response),
      modal: { ondismiss: () => reject(failure ? new Error(failure) : new CheckoutDismissed()) },
    });
    checkout.on('payment.failed', (response) => {
      failure = response.error.description ?? 'The payment failed. No money was taken.';
    });
    checkout.open();
  });
}
