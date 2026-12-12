import { AppError } from '../../core/errors.js';
import type { PaymentPurpose } from './payment.model.js';

/** What the payments module needs to know about an item before taking money for it. */
export interface PayableInfo {
  patientId: string;
  branchId?: string;
  /** Whole rupees. */
  amount: number;
  description: string;
  /** Why it can't be paid now (already paid, cancelled...); undefined when it can. */
  notPayableReason?: string;
  /**
   * True once the item is paid. An online payment that completes after that (it was paid
   * meanwhile at the counter, or in a combined bill) is kept as a refund instead.
   */
  settled?: boolean;
  /** Can only be paid online (e.g. a video consultation): the app offers no "pay at the counter". */
  onlineOnly?: boolean;
}

/** What an invoice shows beyond the payment itself. Amounts are whole rupees. */
export interface InvoiceDetails {
  /** The person the service is for, with the phone given at booking. */
  billTo: { name: string; phone?: string; address?: string };
  /** Extra facts under the invoice number, e.g. ["Booking no.", "HC-…"]. */
  facts: [string, string][];
  items: { description: string; detail?: string; amount: number }[];
  /** Lines between the items and the total; a discount is negative. */
  adjustments: { label: string; amount: number }[];
}

/**
 * Implemented by each module that sells something (appointments, memberships, lab orders).
 * Modules register themselves, so payments never imports them and there are no import cycles.
 */
export interface PayableHandler {
  describe(referenceId: string): Promise<PayableInfo | null>;
  /** Called after the money is in. Must be idempotent: it can run more than once. */
  markPaid(referenceId: string): Promise<void>;
  /** Called when the gateway reports a failed attempt. The patient may still try again. */
  markFailed?(referenceId: string): Promise<void>;
  /** Line items for the invoice. Without it the invoice has one line: the payment's description. */
  invoice?(referenceId: string): Promise<InvoiceDetails | null>;
}

const handlers = new Map<PaymentPurpose, PayableHandler>();

export function registerPayable(purpose: PaymentPurpose, handler: PayableHandler) {
  handlers.set(purpose, handler);
}

export function payableHandler(purpose: PaymentPurpose) {
  const handler = handlers.get(purpose);
  if (!handler) throw new Error(`No payable handler registered for "${purpose}"`);
  return handler;
}

/** Loads the item, checking it exists, belongs to the patient (if given) and can be paid. */
export async function loadPayable(purpose: PaymentPurpose, referenceId: string, patientId?: string) {
  const info = await payableHandler(purpose).describe(referenceId);
  if (!info || (patientId && info.patientId !== patientId)) throw AppError.notFound('Item not found');
  if (info.notPayableReason) throw AppError.badRequest(info.notPayableReason);
  if (info.amount <= 0) throw AppError.badRequest('Nothing to pay');
  return info;
}

/** The item's invoice details, or null when its module gives none. */
export async function invoiceDetails(purpose: PaymentPurpose, referenceId: string) {
  return (await handlers.get(purpose)?.invoice?.(referenceId)) ?? null;
}
