import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import type { PaymentPurpose } from './payment.model.js';

/**
 * Patient app bookings with something to pay (a hospital visit, lab tests) are not confirmed until
 * paid online: they wait this long for the payment (a visit holds its slot meanwhile, but never
 * past its start), then they are released. A payment that still comes in later confirms them if
 * they can still take place, or is refunded.
 */
export const PREPAY_HOLD_MINUTES = 15;

/** When a prepaid app booking's wait for the payment ends. */
export const prepayHoldUntil = (now = new Date(), startsAt?: Date) =>
  new Date(Math.min(now.getTime() + PREPAY_HOLD_MINUTES * 60_000, startsAt?.getTime() ?? Infinity));

/**
 * After a refused payment the slot is kept only this much longer: long enough to try again with
 * another card, without keeping it from others for the whole hold.
 */
export const RETRY_AFTER_FAILURE_MINUTES = 5;
export const retryHoldUntil = (now = new Date()) =>
  new Date(now.getTime() + RETRY_AFTER_FAILURE_MINUTES * 60_000);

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
  /**
   * What the item is worth now: its price less anything cancelled (0 once cancelled itself). Money
   * received above this goes back (see refunds.ts). Left out: the item's module runs its own refunds.
   */
  worth?: number;
  /** What the item's invoice lines add up to, when cancelled (and refunded) lines make that more than `amount`. */
  billed?: number;
  /** The family member it is for; none: the account holder. A bill is for one person. */
  memberId?: string;
  /**
   * Can only be paid online (a video consultation, or an app booking waiting for its payment): the
   * counter can't take it.
   */
  onlineOnly?: boolean;
  /** An app booking waiting for its payment: held until then, let go after. */
  holdUntil?: Date;
  /** A video consultation (the app lists those apart). */
  video?: boolean;
  /** No longer takes place (cancelled, or its time was let go). */
  cancelled?: boolean;
  /** Let go because its payment didn't come in time (or its wait for it is over): book again. */
  released?: boolean;
}

/**
 * What became of a payment, for modules that only follow along (leads). `lost`: paid, but the item
 * could no longer take place, so the money goes back.
 */
export interface PaymentOutcome {
  purpose: PaymentPurpose;
  referenceId: string;
  patientId: string;
  outcome: 'paid' | 'failed' | 'lost';
}
type PaymentOutcomeListener = (outcome: PaymentOutcome) => Promise<void>;
const outcomeListeners: PaymentOutcomeListener[] = [];

/** Listeners must be idempotent: gateways repeat themselves. */
export function onPaymentOutcome(listener: PaymentOutcomeListener) {
  outcomeListeners.push(listener);
}

/** Tells the listeners, once the item's own module has dealt with the payment. Never fails it. */
export async function announceOutcome(
  items: { purpose: PaymentPurpose; referenceId: string }[],
  result: 'paid' | 'failed',
) {
  for (const { purpose, referenceId } of items) {
    try {
      const info = await payableHandler(purpose).describe(referenceId);
      if (!info) continue;
      const outcome = result === 'paid' && info.cancelled ? 'lost' : result;
      for (const listener of outcomeListeners)
        await listener({ purpose, referenceId, patientId: info.patientId, outcome });
    } catch (err) {
      logger.error({ err, purpose, referenceId }, 'A payment listener failed');
    }
  }
}

/** What an invoice shows beyond the payment itself. Amounts are whole rupees. */
export interface InvoiceDetails {
  /** The person the service is for, with the phone given at booking. */
  billTo: { name: string; phone?: string; address?: string };
  /** Extra facts under the invoice number, e.g. ["Booking no.", "HC-…"]. */
  facts: [string, string][];
  items: {
    description: string;
    detail?: string;
    amount: number;
    /** The test names are not for the reception. */ lab?: boolean;
  }[];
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
  /**
   * Ends the item's wait for its payment no later than `until` (never later than it would end
   * anyway). Used to give the items paid together one deadline, so they are let go together.
   */
  shortenHold?(referenceId: string, until: Date): Promise<void>;
  /** Called once all the money for a cancelled item is back with the patient. Must be idempotent. */
  markRefunded?(referenceId: string): Promise<void>;
  /** Line items for the invoice. Without it the invoice has one line: the payment's description. */
  invoice?(referenceId: string): Promise<InvoiceDetails | null>;
}

/** Refunds kept outside the payment itself (video consultations, home collections). */
export interface RefundRange {
  from: Date;
  to: Date;
  branchId?: string;
}
type RefundSource = (range: RefundRange) => Promise<number>;
const refundSources: RefundSource[] = [];

/** A module that keeps its own refunds tells what it gave back in a period, so revenue can leave it out. */
export function registerRefundSource(source: RefundSource) {
  refundSources.push(source);
}

export async function refundedElsewhere(range: RefundRange) {
  const amounts = await Promise.all(refundSources.map((source) => source(range)));
  return amounts.reduce((total, n) => total + n, 0);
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
