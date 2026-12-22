import type { Types } from 'mongoose';

import { AppError } from '../../core/errors.js';
import {
  loadPayable,
  payableHandler,
  registerPayable,
  type InvoiceDetails,
  type PayableInfo,
} from './payables.js';
import { PaymentBillModel, type BillablePurpose, type PaymentBill } from './payment.model.js';
import type { BillDto, CreateBillInput } from './payment.validators.js';

const NOUN: Record<BillablePurpose, string> = {
  appointment: 'The appointment',
  lab_order: 'The lab order',
  home_collection: 'The home sample collection',
  home_visit: 'The doctor home visit',
};
const addUp = (lines: { amount: number }[]) => lines.reduce((sum, l) => sum + l.amount, 0);
const LINE_LABEL: Record<BillablePurpose, string> = {
  appointment: 'Doctor consultation',
  lab_order: 'Lab tests',
  home_collection: 'Home sample collection',
  home_visit: 'Doctor home visit',
};

const loadBill = (id: string) => PaymentBillModel.findById(id).lean<PaymentBill>().exec();

/** Each item of a bill with what its own module says about it now (amount, payable or not). */
export async function billParts(bill: PaymentBill) {
  return Promise.all(
    bill.parts.map(async (part) => {
      const referenceId = part.referenceId.toString();
      const info = await payableHandler(part.purpose).describe(referenceId);
      return { purpose: part.purpose, referenceId, info };
    }),
  );
}

type Part = Awaited<ReturnType<typeof billParts>>[number];

/** Why a bill can't be paid as a whole, or undefined when it can. */
function notPayableReason(parts: Part[]) {
  if (parts.every((p) => p.info?.settled)) return 'This bill is already paid';
  const blocked = parts.find((p) => !p.info || p.info.notPayableReason || p.info.amount <= 0);
  if (!blocked) return undefined;
  const why = !blocked.info
    ? `${NOUN[blocked.purpose]} no longer exists.`
    : blocked.info.notPayableReason
      ? `${blocked.info.notPayableReason.replace(/\.$/, '')}.`
      : `${NOUN[blocked.purpose]} has nothing to pay.`;
  // The rest can still be paid on its own only when something of it is still payable.
  const rest = parts.some((p) => p !== blocked && p.info && !p.info.notPayableReason && p.info.amount > 0);
  return rest ? `${why} Pay for the rest on its own.` : why;
}

registerPayable('combined', {
  async describe(id) {
    const bill = await loadBill(id);
    if (!bill) return null;
    const parts = await billParts(bill);
    const reason = notPayableReason(parts);
    const known = parts.filter((p): p is Part & { info: PayableInfo } => p.info !== null);
    // The parts are held until the first of them is let go.
    const holds = known.flatMap((p) => (p.info.holdUntil ? [p.info.holdUntil.getTime()] : []));
    const holdUntil = holds.length ? new Date(Math.min(...holds)) : undefined;
    return {
      patientId: bill.patientId.toString(),
      ...(known[0]?.info.branchId && { branchId: known[0].info.branchId }),
      amount: known.reduce((sum, p) => sum + p.info.amount, 0),
      description:
        known
          .map((p) => p.info.description)
          .join(' + ')
          .slice(0, 250) || 'Combined bill',
      // Any part already paid means money for it arrived some other way: refund this payment.
      settled: known.some((p) => p.info.settled),
      ...(known.some((p) => p.info.onlineOnly) && { onlineOnly: true }),
      ...(holdUntil && { holdUntil }),
      ...(known.some((p) => p.info.released) && { released: true }),
      ...(reason && { notPayableReason: reason }),
    };
  },

  async markPaid(id) {
    const bill = await loadBill(id);
    if (!bill) return;
    for (const part of bill.parts) await payableHandler(part.purpose).markPaid(part.referenceId.toString());
  },

  async markFailed(id) {
    const bill = await loadBill(id);
    if (!bill) return;
    for (const part of bill.parts)
      await payableHandler(part.purpose).markFailed?.(part.referenceId.toString());
  },

  /** The items of every part, each part's lines under its own heading. */
  async invoice(id) {
    const bill = await loadBill(id);
    if (!bill) return null;
    const merged: InvoiceDetails = { billTo: { name: '' }, facts: [], items: [], adjustments: [] };
    for (const part of await billParts(bill)) {
      if (!part.info) continue;
      const details = await payableHandler(part.purpose)
        .invoice?.(part.referenceId)
        .catch(() => null);
      if (!merged.billTo.name && details) merged.billTo = details.billTo;
      merged.facts.push(...(details?.facts ?? []));
      // Discounts are folded into their part's lines, so each part's lines add up to its amount.
      const lines = details?.items.length
        ? [...details.items, ...details.adjustments.map((a) => ({ description: a.label, amount: a.amount }))]
        : [];
      const billed = part.info.billed ?? part.info.amount;
      const adds = addUp(lines) === billed;
      merged.items.push(
        ...(adds
          ? lines
          : [{ description: LINE_LABEL[part.purpose], detail: part.info.description, amount: billed }]),
      );
    }
    return merged;
  },
});

export const billService = {
  /**
   * Groups a patient's unpaid doctor visit and lab tests (at the lab or at home) into one bill to pay together.
   * Every item must be the patient's own, unpaid and with something to pay.
   */
  async create({ items }: CreateBillInput, patientId: string): Promise<BillDto> {
    const infos = await Promise.all(items.map((i) => loadPayable(i.purpose, i.referenceId, patientId)));
    // What the patient comes to the hospital for is at one branch. A video consultation, a home
    // collection or a home visit is not, so it can be paid with a visit or tests at any branch.
    const atHome = (n: number) =>
      items[n]!.purpose === 'home_collection' || items[n]!.purpose === 'home_visit';
    const atBranch = infos.filter((info, n) => !atHome(n) && !info.video);
    if (new Set(atBranch.map((i) => i.branchId)).size > 1)
      throw AppError.badRequest(
        'The appointment and the lab tests are at different branches, so they are paid separately',
      );
    if (new Set(infos.map((i) => i.memberId ?? '')).size > 1)
      throw AppError.badRequest(
        'The appointment and the lab tests are for different people, so they are paid separately',
      );
    const bill = await PaymentBillModel.create({
      patientId,
      parts: items.map((i) => ({
        purpose: i.purpose,
        referenceId: i.referenceId as unknown as Types.ObjectId,
      })),
    });
    // One bill, one deadline: each item waits for the payment only as long as the first of them,
    // so they are let go together and never one without the other.
    const holds = infos.flatMap((i) => (i.holdUntil ? [i.holdUntil.getTime()] : []));
    if (holds.length) {
      const until = new Date(Math.min(...holds));
      for (const i of items) await payableHandler(i.purpose).shortenHold?.(i.referenceId, until);
    }
    return {
      id: bill._id.toString(),
      items: items.map((i, n) => ({ ...i, description: infos[n]!.description, amount: infos[n]!.amount })),
      total: infos.reduce((sum, i) => sum + i.amount, 0),
    };
  },

  /** The parts of a bill, for the payment screen and for the payment record. */
  async parts(id: string) {
    const bill = await loadBill(id);
    if (!bill) throw AppError.notFound('Bill not found');
    return billParts(bill);
  },
};
