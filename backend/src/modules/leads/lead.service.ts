import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError, isDuplicateKeyError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { logger } from '../../core/logger.js';
import { parseMobile } from '../../core/mobile.js';
import { crudRepository, searchFilter } from '../../infra/crud-repository.js';
import { onPaymentOutcome, type PaymentOutcome } from '../payments/index.js';
import { LeadModel, type Lead, type LeadService } from './lead.model.js';
import type {
  LeadDto,
  LeadStatus,
  ListLeadsQuery,
  SaveLeadInput,
  UpdateLeadInput,
} from './lead.validators.js';

/** Without a sign of life for this long, the visitor has left. */
export const ABANDONED_AFTER_MINUTES = 30;

const repository = crudRepository(LeadModel, {
  populate: [
    { path: 'doctorId', select: 'name' },
    { path: 'departmentId', select: 'name' },
    { path: 'branchId', select: 'name' },
    { path: 'testIds', select: 'name' },
  ],
  sort: { lastActivityAt: -1 },
});

/** One spelling per phone, so "+91 98765 43210" and "9876543210" are the same lead. */
export const leadPhone = (phone: string) => parseMobile(phone) ?? phone.replace(/\D/g, '');

const idleSince = (now: Date) => new Date(now.getTime() - ABANDONED_AFTER_MINUTES * 60_000);

/** A booking's time is held for its payment until `holdUntil`; some have no such limit. */
const stillHeld = (l: Lead, now: Date) => !l.booking?.holdUntil || l.booking.holdUntil > now;

export function leadStatus(l: Lead, now = new Date()): LeadStatus {
  if (l.status !== 'open') return l.status;
  if (l.payment === 'failed') return 'payment_failed';
  if (l.payment === 'lost') return 'slot_lost';
  if (l.payment === 'pending' && stillHeld(l, now)) return 'payment_pending';
  return l.payment !== 'pending' && l.lastActivityAt > idleSince(now) ? 'in_progress' : 'abandoned';
}

/** The same rules as `leadStatus`, as a database filter. */
function statusFilter(status: ListLeadsQuery['status'], now = new Date()): Record<string, unknown> {
  switch (status) {
    case undefined:
      return {};
    case 'open':
    case 'converted':
    case 'closed':
      return { status };
    case 'payment_failed':
      return { status: 'open', payment: 'failed' };
    case 'slot_lost':
      return { status: 'open', payment: 'lost' };
    case 'payment_pending':
      return {
        status: 'open',
        payment: 'pending',
        $and: [{ $or: [{ 'booking.holdUntil': { $exists: false } }, { 'booking.holdUntil': { $gt: now } }] }],
      };
    case 'in_progress':
      return { status: 'open', payment: { $exists: false }, lastActivityAt: { $gt: idleSince(now) } };
    case 'abandoned':
      return {
        status: 'open',
        $and: [
          {
            $or: [
              { payment: { $exists: false }, lastActivityAt: { $lte: idleSince(now) } },
              { payment: 'pending', 'booking.holdUntil': { $lte: now } },
            ],
          },
        ],
      };
  }
}

type Populated = { _id: Types.ObjectId; name?: string } | Types.ObjectId;
/** Nothing when it was deleted since. */
function ref(value: unknown) {
  const v = value as Populated | undefined;
  return v && 'name' in v && v.name ? { id: v._id.toString(), name: v.name } : undefined;
}

function toDto(l: Lead, now = new Date()): LeadDto {
  const doctor = ref(l.doctorId);
  const department = ref(l.departmentId);
  const branch = ref(l.branchId);
  return {
    id: l._id.toString(),
    status: leadStatus(l, now),
    step: l.step,
    name: l.name,
    phone: l.phone,
    ...(l.fatherName && { fatherName: l.fatherName }),
    ...(l.age !== undefined && { age: l.age }),
    ...(l.dateOfBirth && { dateOfBirth: l.dateOfBirth }),
    ...(l.address && { address: l.address }),
    ...(l.illness && { illness: l.illness }),
    ...(l.serviceType && { serviceType: l.serviceType }),
    ...(doctor && { doctor }),
    ...(department && { department }),
    ...(branch && { branch }),
    tests: (l.testIds ?? []).flatMap((t) => ref(t) ?? []),
    ...(l.pincode && { pincode: l.pincode }),
    ...(l.date && { date: l.date }),
    ...(l.time && { time: l.time }),
    hasAccount: Boolean(l.userId),
    ...(l.booking && { amount: l.booking.amount }),
    attempts: l.attempts,
    ...(l.contactedAt && { contactedAt: l.contactedAt.toISOString() }),
    ...(l.note && { note: l.note }),
    lastActivityAt: l.lastActivityAt.toISOString(),
    ...(l.convertedAt && { convertedAt: l.convertedAt.toISOString() }),
    createdAt: l.createdAt.toISOString(),
  };
}

/** What the form sends whole each time: anything left out was cleared or no longer applies. */
const FORM_FIELDS = [
  'fatherName',
  'age',
  'dateOfBirth',
  'address',
  'illness',
  'serviceType',
  'doctorId',
  'departmentId',
  'branchId',
  'testIds',
  'pincode',
  'date',
  'time',
] as const;

async function save(input: SaveLeadInput, userId: string | undefined, now: Date): Promise<boolean> {
  const phone = leadPhone(input.phone);
  const [mine, samePhone] = await Promise.all([
    LeadModel.findOne({ sessionId: input.sessionId }).sort({ createdAt: -1 }).lean<Lead>().exec(),
    LeadModel.findOne({ phone, status: 'open' }).lean<Lead>().exec(),
  ]);
  // A save that was still on its way when the booking was confirmed must not open a new lead.
  if (mine?.status === 'converted') return false;

  const set: Record<string, unknown> = {
    sessionId: input.sessionId,
    phone,
    name: input.name,
    step: input.step,
    lastActivityAt: now,
    ...(userId && { userId }),
  };
  const unset: Record<string, 1> = {};
  for (const field of FORM_FIELDS) {
    if (input[field] === undefined) unset[field] = 1;
    else set[field] = input[field];
  }
  // Back in the form after a payment that didn't work out: that booking is behind them.
  unset.payment = 1;

  const open = mine?.status === 'open' ? mine : null;
  const target = samePhone ?? open;
  if (!target) {
    await LeadModel.create(Object.fromEntries(Object.entries(set)));
    return true;
  }
  // The number was corrected to one that has an open lead already: keep one of the two.
  const merged = open && samePhone && !open._id.equals(samePhone._id) ? open : null;
  if (merged) await LeadModel.deleteOne({ _id: merged._id }).exec();
  const anotherVisit = target.sessionId !== input.sessionId && !merged;
  const updated = await LeadModel.updateOne(
    { _id: target._id, status: 'open' },
    { $set: set, $unset: unset, ...(anotherVisit && { $inc: { attempts: 1 } }) },
  ).exec();
  return updated.matchedCount === 1;
}

/** The services a paid booking of each kind can have come from. */
const SERVICES: Partial<Record<PaymentOutcome['purpose'], LeadService[]>> = {
  appointment: ['doctor', 'hospital', 'video'],
  lab_order: ['lab_test'],
  home_collection: ['home_sample'],
  home_visit: ['home_visit'],
};

const converted = (now = new Date()) => ({
  $set: { status: 'converted' as const, convertedAt: now, lastActivityAt: now },
  $unset: { payment: 1 as const },
});

async function convert({ purpose, referenceId, patientId }: Omit<PaymentOutcome, 'outcome'>) {
  const byBooking = await LeadModel.updateMany(
    // Also one staff closed meanwhile: they booked after all.
    { 'booking.referenceId': referenceId, status: { $in: ['open', 'closed'] } },
    converted(),
  ).exec();
  const services = SERVICES[purpose];
  if (byBooking.matchedCount || !services) return;
  if (await LeadModel.exists({ 'booking.referenceId': referenceId }).exec()) return; // a repeated event
  // Finished the same kind of booking another way (a different page, another device): nobody to call back.
  await LeadModel.updateMany(
    { userId: patientId, status: 'open', serviceType: { $in: services } },
    converted(),
  ).exec();
}

onPaymentOutcome(async (o) => {
  if (o.outcome === 'paid') return convert(o);
  await LeadModel.updateMany(
    { 'booking.referenceId': o.referenceId, status: 'open' },
    { $set: { payment: o.outcome, lastActivityAt: new Date() } },
  ).exec();
});

export const leadService = {
  /** The booking form saves its progress. False: nothing to save any more (already booked). */
  async save(input: SaveLeadInput, actor?: AuthUser) {
    // Staff trying the form out are not leads.
    if (actor && actor.role !== 'patient') return { saved: false };
    const now = new Date();
    try {
      return { saved: await save(input, actor?.id, now) };
    } catch (err) {
      // Two tabs saved the same phone at once: the other one made the lead, so add to it.
      if (!isDuplicateKeyError(err)) throw err;
      return { saved: await save(input, actor?.id, now) };
    }
  },

  /**
   * A booking was made from the form. `confirmed`: nothing to pay now (free, or paid at
   * collection), so the lead is done; otherwise it waits for the payment. Never fails the booking.
   */
  async attachBooking(
    sessionId: string | undefined,
    booking: {
      purpose: PaymentOutcome['purpose'];
      referenceId: string;
      amount: number;
      holdUntil?: string;
      confirmed: boolean;
    },
    actor: AuthUser,
  ) {
    if (actor.role !== 'patient') return;
    const { purpose, referenceId, amount, holdUntil, confirmed } = booking;
    try {
      if (sessionId)
        await LeadModel.updateOne(
          { sessionId, status: 'open' },
          {
            $set: {
              userId: actor.id,
              step: 'payment',
              payment: 'pending',
              lastActivityAt: new Date(),
              booking: {
                purpose,
                referenceId: new Types.ObjectId(referenceId),
                amount,
                ...(holdUntil && { holdUntil: new Date(holdUntil) }),
              },
            },
          },
        ).exec();
      if (confirmed) await convert({ purpose, referenceId, patientId: actor.id });
    } catch (err) {
      logger.error({ err, purpose, referenceId }, 'Could not update the lead of a booking');
    }
  },

  async list({ page, limit, status, search, serviceType }: ListLeadsQuery) {
    const digits = search?.replace(/\D/g, '');
    const { items, total } = await repository.list(
      {
        ...statusFilter(status),
        serviceType,
        // Phones are stored without spaces, so "98765 43210" has to be searched as its digits.
        ...(digits && digits.length >= 4 && /^[+\d\s-]+$/.test(search!)
          ? { phone: new RegExp(leadPhone(search!)) }
          : searchFilter(search, ['name', 'phone'])),
      },
      { page, limit },
    );
    const now = new Date();
    return { items: items.map((l) => toDto(l, now)), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async update(id: string, { contacted, closed, note }: UpdateLeadInput) {
    const lead = await repository.findById(id);
    if (!lead) throw AppError.notFound('Lead not found');
    if (closed !== undefined && lead.status === 'converted')
      throw AppError.badRequest('This patient has already booked');
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    if (contacted === true) set.contactedAt = new Date();
    if (contacted === false) unset.contactedAt = 1;
    if (note === '') unset.note = 1;
    else if (note) set.note = note;
    if (closed !== undefined) set.status = closed ? 'closed' : 'open';
    try {
      const updated = await LeadModel.updateOne(
        // Unless they booked while staff had it open.
        { _id: id, ...(closed !== undefined && { status: { $ne: 'converted' } }) },
        {
          ...(Object.keys(set).length && { $set: set }),
          ...(Object.keys(unset).length && { $unset: unset }),
        },
      ).exec();
      if (!updated.matchedCount) throw AppError.badRequest('This patient has already booked');
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      throw AppError.conflict('This phone number has a newer open lead');
    }
    return toDto((await repository.findById(id))!);
  },

  /** When an account is deleted: everything typed under it, or under its number. */
  removeAllFor: (userId: string, mobile?: string) =>
    LeadModel.deleteMany({ $or: [{ userId }, ...(mobile ? [{ phone: leadPhone(mobile) }] : [])] }).exec(),
};
