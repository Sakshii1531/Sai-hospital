import type { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { formatHospitalDate } from '../../core/time/hospital-time.js';
import { crudRepository } from '../../infra/crud-repository.js';
import { paymentService, registerPayable } from '../payments/index.js';
import { userService } from '../users/index.js';
import { benefitCount, normalizeBenefits } from './benefits.js';
import { MembershipModel, type Membership } from './membership.model.js';
import type {
  ListMembershipsQuery,
  MembershipDto,
  PurchaseMembershipInput,
  SellMembershipInput,
} from './membership.validators.js';
import { membershipPlanService } from './membership-plan.service.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };
const oid = (id: string) => id as unknown as Types.ObjectId;

const repository = {
  ...crudRepository(MembershipModel, {
    populate: [
      { path: 'patientId', select: 'name email phone' },
      { path: 'planId', select: 'name' },
    ],
  }),
};

/** Active and within its dates: the only state in which benefits apply. */
const activeFilter = (now = new Date()) => ({
  status: 'active' as const,
  startsAt: { $lte: now },
  endsAt: { $gt: now },
});

function displayStatus(m: Membership, now = new Date()): MembershipDto['status'] {
  if (m.status === 'active' && m.endsAt && m.endsAt <= now) return 'expired';
  return m.status;
}

export function toMembershipDto(m: Membership): MembershipDto {
  const patient = m.patientId as Ref;
  const plan = m.planId as Ref;
  return {
    id: m._id.toString(),
    patient:
      'name' in patient
        ? { id: patient._id.toString(), name: patient.name, email: patient.email ?? '', ...(patient.phone && { phone: patient.phone }) }
        : { id: patient.toString(), name: '', email: '' },
    plan: { id: toRef(plan).id, name: m.name },
    price: m.price,
    validityDays: m.validityDays,
    benefits: normalizeBenefits(m.benefits ?? []),
    freeConsultations: m.freeConsultations,
    freeConsultationsLeft: Math.max(0, m.freeConsultations - m.freeConsultationsUsed),
    freeCheckups: m.freeCheckups ?? 0,
    freeCheckupsLeft: Math.max(0, (m.freeCheckups ?? 0) - (m.freeCheckupsUsed ?? 0)),
    status: displayStatus(m),
    ...(m.startsAt && { startsAt: m.startsAt.toISOString() }),
    ...(m.endsAt && { endsAt: m.endsAt.toISOString() }),
    soldBy: m.soldBy,
    createdAt: m.createdAt.toISOString(),
  };
}

async function assertNoActiveMembership(patientId: string) {
  const active = await MembershipModel.findOne({ patientId, ...activeFilter() })
    .lean<Membership>()
    .exec();
  if (active) {
    throw AppError.conflict(
      `There is already an active ${active.name} membership until ${formatHospitalDate(active.endsAt!)}`,
    );
  }
}

async function createPending(patientId: string, planId: string, soldBy: Membership['soldBy']) {
  const plan = await membershipPlanService.getById(planId, { activeOnly: true });
  // Only one unpaid membership at a time: older unpaid ones are abandoned.
  await MembershipModel.updateMany({ patientId, status: 'pending' }, { status: 'cancelled' }).exec();
  return repository.create({
    patientId: oid(patientId),
    planId: oid(plan.id),
    name: plan.name,
    price: plan.price,
    validityDays: plan.validityDays,
    benefits: plan.benefits,
    freeConsultations: benefitCount(plan.benefits, 'free_consultations'),
    freeCheckups: benefitCount(plan.benefits, 'free_health_checkups'),
    status: 'pending',
    soldBy,
  });
}

/** Starts the membership the moment it is paid. Idempotent. */
async function activate(id: string) {
  const membership = await MembershipModel.findOne({ _id: id, status: 'pending' }).lean<Membership>().exec();
  if (!membership) return;
  const startsAt = new Date();
  await MembershipModel.updateOne(
    { _id: id, status: 'pending' },
    {
      status: 'active',
      startsAt,
      endsAt: new Date(startsAt.getTime() + membership.validityDays * 86_400_000),
    },
  ).exec();
}

registerPayable('membership', {
  async describe(id) {
    const m = await MembershipModel.findById(id).lean<Membership>().exec();
    if (!m) return null;
    return {
      patientId: m.patientId.toString(),
      amount: m.price,
      description: `Membership · ${m.name}`,
      ...(m.status !== 'pending' && { notPayableReason: 'This membership is not awaiting payment' }),
    };
  },
  markPaid: activate,
});

export const membershipService = {
  /** Patient chooses a plan; they then pay for it through /payments/checkout. */
  async purchase({ planId }: PurchaseMembershipInput, actor: AuthUser) {
    await assertNoActiveMembership(actor.id);
    return toMembershipDto(await createPending(actor.id, planId, 'patient'));
  },

  /** Front desk sells a plan and records the counter payment, which activates it. */
  async sell({ patientId, planId, method, note }: SellMembershipInput, actor: AuthUser) {
    const patient = await userService.getById(patientId);
    if (patient.role !== 'patient' || !patient.isActive)
      throw AppError.badRequest('Not an active patient account');
    await assertNoActiveMembership(patientId);
    const pending = await createPending(patientId, planId, 'admin');
    if (pending.price > 0) {
      await paymentService.recordCounter(
        { purpose: 'membership', referenceId: pending._id.toString(), method, note },
        actor,
      );
    } else {
      await activate(pending._id.toString());
    }
    return toMembershipDto((await repository.findById(pending._id.toString()))!);
  },

  async listMine(patientId: string) {
    const items = await MembershipModel.find({ patientId, status: { $ne: 'cancelled' } })
      .populate([{ path: 'planId', select: 'name' }])
      .sort({ createdAt: -1 })
      .limit(20)
      .lean<Membership[]>()
      .exec();
    return items.map(toMembershipDto);
  },

  async list({ page, limit, status, ...filter }: ListMembershipsQuery) {
    const now = new Date();
    const statusFilter =
      status === 'active'
        ? activeFilter(now)
        : status === 'expired'
          ? { status: 'active', endsAt: { $lte: now } }
          : status
            ? { status }
            : {};
    const { items, total } = await repository.list({ ...filter, ...statusFilter }, { page, limit });
    return { items: items.map(toMembershipDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** The membership whose benefits apply to this patient right now, if any. */
  activeFor(patientId: string) {
    return MembershipModel.findOne({ patientId, ...activeFilter() })
      .lean<Membership>()
      .exec();
  },

  /** Atomically takes one free consultation; false if none are left. */
  async useFreeConsultation(membershipId: Types.ObjectId) {
    const result = await MembershipModel.updateOne(
      { _id: membershipId, $expr: { $lt: ['$freeConsultationsUsed', '$freeConsultations'] } },
      { $inc: { freeConsultationsUsed: 1 } },
    ).exec();
    return result.modifiedCount === 1;
  },

  /** Gives a free consultation back (appointment cancelled). */
  async releaseFreeConsultation(membershipId: Types.ObjectId) {
    await MembershipModel.updateOne(
      { _id: membershipId, freeConsultationsUsed: { $gt: 0 } },
      { $inc: { freeConsultationsUsed: -1 } },
    ).exec();
  },

  /** Front desk: records one free health check-up as used. */
  async useFreeCheckup(id: string) {
    const result = await MembershipModel.updateOne(
      { _id: id, ...activeFilter(), $expr: { $lt: ['$freeCheckupsUsed', '$freeCheckups'] } },
      { $inc: { freeCheckupsUsed: 1 } },
    ).exec();
    if (result.modifiedCount !== 1) {
      const m = await MembershipModel.findById(id).lean<Membership>().exec();
      if (!m) throw AppError.notFound('Membership not found');
      if (displayStatus(m) !== 'active' || !m.startsAt || m.startsAt > new Date())
        throw AppError.badRequest('This membership is not active');
      throw AppError.badRequest('No free health check-ups left on this membership');
    }
    return toMembershipDto((await repository.findById(id))!);
  },

  countActive: () => MembershipModel.countDocuments(activeFilter()).exec(),
};
