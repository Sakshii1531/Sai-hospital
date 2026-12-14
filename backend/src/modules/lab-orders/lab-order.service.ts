import { randomBytes } from 'node:crypto';

import { Types } from 'mongoose';

import type { AuthUser } from '../../core/auth/jwt.js';
import { AppError } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { toRef } from '../../core/http/refs.js';
import { hospitalToday } from '../../core/time/hospital-time.js';
import { crudRepository, escapeRegex } from '../../infra/crud-repository.js';
import { storage } from '../../infra/storage.js';
import { branchService } from '../branches/index.js';
import { diagnosticTestService } from '../diagnostics/index.js';
import { familyService, toForMemberDto } from '../family/index.js';
import { discountFor, findBenefit, membershipService } from '../memberships/index.js';
import { registerPayable } from '../payments/index.js';
import { userService } from '../users/index.js';
import { LabOrderModel, type LabOrder, type LabOrderStatus } from './lab-order.model.js';
import type {
  CreateLabOrderInput,
  LabOrderDto,
  ListLabOrdersQuery,
  MyLabOrdersQuery,
  UpdateLabOrderStatusInput,
} from './lab-order.validators.js';

type Ref = Types.ObjectId | { _id: Types.ObjectId; name: string; email?: string; phone?: string };
const oid = (id: string) => id as unknown as Types.ObjectId;

const MAX_DAYS_AHEAD = 60;

const TRANSITIONS: Record<LabOrderStatus, LabOrderStatus[]> = {
  ordered: ['sample_collected', 'processing', 'cancelled'],
  sample_collected: ['processing', 'report_ready', 'cancelled'],
  processing: ['report_ready', 'cancelled'],
  report_ready: [],
  cancelled: [],
};

/** Report files we accept, checked by their first bytes, not just the declared type. */
const ALLOWED_FILES = [
  { mimeType: 'application/pdf', extension: '.pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  { mimeType: 'image/jpeg', extension: '.jpg', magic: [0xff, 0xd8, 0xff] },
  { mimeType: 'image/png', extension: '.png', magic: [0x89, 0x50, 0x4e, 0x47] },
];

const repository = crudRepository(LabOrderModel, {
  populate: [
    { path: 'patientId', select: 'name email phone' },
    { path: 'branchId', select: 'name' },
  ],
});

export function toLabOrderDto(o: LabOrder, { forPatient = false } = {}): LabOrderDto {
  const patient = o.patientId as Ref;
  const reportsLocked = forPatient && o.paymentStatus !== 'paid';
  return {
    id: o._id.toString(),
    orderNo: o.orderNo,
    patient:
      'name' in patient
        ? { id: patient._id.toString(), name: patient.name, email: patient.email ?? '', ...(patient.phone && { phone: patient.phone }) }
        : { id: patient.toString(), name: '', email: '' },
    ...(o.forPerson && { forMember: toForMemberDto(o.forPerson) }),
    branch: toRef(o.branchId as Ref),
    items: o.items.map((i) => ({
      testId: i.testId.toString(),
      name: i.name,
      code: i.code,
      category: i.category,
      price: i.price,
    })),
    subtotal: o.subtotal,
    discount: o.discount,
    total: o.total,
    date: o.date,
    status: o.status,
    paymentStatus: o.paymentStatus,
    reports: reportsLocked
      ? []
      : o.reports.map((r) => ({
          id: r._id.toString(),
          fileName: r.fileName,
          mimeType: r.mimeType,
          size: r.size,
          uploadedAt: r.uploadedAt.toISOString(),
        })),
    reportsLocked: reportsLocked && o.reports.length > 0,
    ...(o.notes && { notes: o.notes }),
    ...(o.cancelReason && { cancelReason: o.cancelReason }),
    bookedBy: o.bookedBy,
    createdAt: o.createdAt.toISOString(),
  };
}

const ownerId = (o: LabOrder) => {
  const patient = o.patientId as Ref;
  return 'name' in patient ? patient._id.toString() : patient.toString();
};

/** LAB-261204-7KQ2XA */
const newOrderNo = () =>
  `LAB-${hospitalToday().slice(2).replaceAll('-', '')}-${randomBytes(4).toString('hex').slice(0, 6).toUpperCase()}`;

async function load(id: string, actor?: AuthUser) {
  const order = await repository.findById(id);
  if (!order || (actor && actor.role !== 'admin' && ownerId(order) !== actor.id)) {
    throw AppError.notFound('Lab order not found');
  }
  return order;
}

/** "Report for CBC.pdf" stays readable; anything odd in a client-supplied name is removed. */
function cleanFileName(name: string, extension: string) {
  const base = name
    .replace(/\.[^.]*$/, '')
    .replace(/[^\w\s.()-]/g, '')
    .trim()
    .slice(0, 100);
  return `${base || 'report'}${extension}`;
}

registerPayable('lab_order', {
  async describe(id) {
    const o = await repository.findById(id);
    if (!o) return null;
    const reason =
      o.status === 'cancelled'
        ? 'This order was cancelled'
        : o.paymentStatus !== 'unpaid'
          ? 'This order is already paid'
          : undefined;
    return {
      patientId: ownerId(o),
      branchId: toRef(o.branchId as Ref).id,
      amount: o.total,
      description: `Lab order ${o.orderNo} · ${o.items.length} test${o.items.length === 1 ? '' : 's'}${o.forPerson ? ` · for ${o.forPerson.name}` : ''}`,
      settled: o.paymentStatus === 'paid',
      ...(reason && { notPayableReason: reason }),
    };
  },
  async markPaid(id) {
    await LabOrderModel.updateOne({ _id: id, paymentStatus: 'unpaid' }, { paymentStatus: 'paid' }).exec();
  },
  async invoice(id) {
    const o = await repository.findById(id);
    if (!o) return null;
    const patient = o.patientId as Ref;
    const holder = 'name' in patient ? patient : undefined;
    return {
      billTo: { name: o.forPerson?.name ?? holder?.name ?? '', ...(holder?.phone && { phone: holder.phone }) },
      facts: [['Lab order', o.orderNo]],
      items: o.items.map((i) => ({ description: i.name, detail: `${i.code} · ${i.category}`, amount: i.price })),
      adjustments: o.discount ? [{ label: 'Membership discount', amount: -o.discount }] : [],
    };
  },
});

export const labOrderService = {
  async create(input: CreateLabOrderInput, actor: AuthUser) {
    const isAdmin = actor.role === 'admin';
    if (isAdmin && !input.patientId)
      throw AppError.badRequest('patientId is required when ordering for a patient');
    const patientId = isAdmin ? input.patientId! : actor.id;
    if (isAdmin) {
      const patient = await userService.getById(patientId);
      if (patient.role !== 'patient' || !patient.isActive)
        throw AppError.badRequest('Not an active patient account');
    }
    const ahead = Math.round((Date.parse(input.date) - Date.parse(hospitalToday())) / 86_400_000);
    if (ahead < 0 || ahead > MAX_DAYS_AHEAD) {
      throw AppError.badRequest(`Pick a date between today and ${MAX_DAYS_AHEAD} days ahead`);
    }
    await branchService.assertAssignable(input.branchId);

    const tests = await diagnosticTestService.orderable(input.testIds, input.branchId);
    const subtotal = tests.reduce((sum, t) => sum + t.price, 0);
    const forPerson = input.familyMemberId
      ? await familyService.forPerson(patientId, input.familyMemberId)
      : undefined;
    // Membership benefits belong to the account holder: family members' tests are full price.
    const membership = forPerson ? null : await membershipService.activeFor(patientId);
    const discount = discountFor(subtotal, findBenefit(membership?.benefits, 'diagnostics_discount'));

    const order = await repository.create({
      orderNo: newOrderNo(),
      patientId: oid(patientId),
      ...(forPerson && { forPerson }),
      branchId: oid(input.branchId),
      items: tests.map((t) => ({
        testId: t._id,
        name: t.name,
        code: t.code,
        category: t.category,
        price: t.price,
      })),
      subtotal,
      discount,
      total: subtotal - discount,
      ...(discount > 0 && { membershipId: membership!._id }),
      date: input.date,
      // A zero total (free tests) needs no payment.
      paymentStatus: subtotal - discount === 0 ? 'paid' : 'unpaid',
      ...(input.notes && { notes: input.notes }),
      bookedBy: isAdmin ? 'admin' : 'patient',
    });
    return toLabOrderDto(order, { forPatient: !isAdmin });
  },

  async listMine(patientId: string, { page, limit }: MyLabOrdersQuery) {
    const { items, total } = await repository.list({ patientId }, { page, limit });
    return {
      items: items.map((o) => toLabOrderDto(o, { forPatient: true })),
      meta: buildPaginationMeta({ page, limit }, total),
    };
  },

  async list({ page, limit, search, ...filter }: ListLabOrdersQuery) {
    const { items, total } = await repository.list(
      { ...filter, ...(search && { orderNo: new RegExp(escapeRegex(search), 'i') }) },
      { page, limit },
    );
    return { items: items.map((o) => toLabOrderDto(o)), meta: buildPaginationMeta({ page, limit }, total) };
  },

  async getById(id: string, actor: AuthUser) {
    return toLabOrderDto(await load(id, actor), { forPatient: actor.role !== 'admin' });
  },

  /** A patient's orders still in progress (for account deletion). */
  openForPatient(patientId: string) {
    return LabOrderModel.find({
      patientId,
      status: { $in: ['ordered', 'sample_collected', 'processing'] },
    })
      .lean<LabOrder[]>()
      .exec();
  },

  async cancelOwn(id: string, actor: AuthUser, reason?: string) {
    const order = await load(id, actor);
    if (order.status !== 'ordered') throw AppError.badRequest('Only orders not yet started can be cancelled');
    if (order.paymentStatus === 'paid') {
      throw AppError.badRequest('This order is paid: please contact the hospital to cancel it');
    }
    return this.applyStatus(id, 'cancelled', reason);
  },

  async updateStatus(id: string, { status, reason }: UpdateLabOrderStatusInput) {
    const order = await load(id);
    if (!TRANSITIONS[order.status].includes(status)) {
      throw AppError.badRequest(
        `Cannot change a ${order.status.replace('_', ' ')} order to ${status.replace('_', ' ')}`,
      );
    }
    return this.applyStatus(id, status, reason);
  },

  async applyStatus(id: string, status: LabOrderStatus, reason?: string) {
    const updated = await repository.updateById(id, {
      status,
      ...(status === 'cancelled' && reason && { cancelReason: reason }),
    });
    if (!updated) throw AppError.notFound('Lab order not found');
    return toLabOrderDto(updated);
  },

  /** Stores the file privately and marks the order's report as ready. */
  async addReport(id: string, file: { buffer: Buffer; originalname: string } | undefined, actor: AuthUser) {
    if (!file) throw AppError.badRequest('Attach the report file');
    const kind = ALLOWED_FILES.find((k) => k.magic.every((byte, i) => file.buffer[i] === byte));
    if (!kind) throw AppError.badRequest('Upload a PDF, JPG or PNG file');

    const order = await load(id);
    if (order.status === 'cancelled') throw AppError.badRequest('This order was cancelled');

    const stored = await storage.save(file.buffer, { folder: 'reports', extension: kind.extension });
    const updated = await LabOrderModel.findByIdAndUpdate(
      id,
      {
        $push: {
          reports: {
            fileName: cleanFileName(file.originalname, kind.extension),
            mimeType: kind.mimeType,
            size: file.buffer.length,
            storageKey: stored.key,
            provider: stored.provider,
            uploadedBy: new Types.ObjectId(actor.id),
          },
        },
        status: 'report_ready',
      },
      { new: true },
    ).exec();
    if (!updated) {
      await storage.remove(stored);
      throw AppError.notFound('Lab order not found');
    }
    return toLabOrderDto(await load(id));
  },

  async removeReport(id: string, reportId: string) {
    const order = await load(id);
    const report = order.reports.find((r) => r._id.toString() === reportId);
    if (!report) throw AppError.notFound('Report not found');
    await LabOrderModel.updateOne({ _id: id }, { $pull: { reports: { _id: report._id } } }).exec();
    await storage.remove({ key: report.storageKey, provider: report.provider });
    return toLabOrderDto(await load(id));
  },

  /** A short-lived download link. Patients get one only for paid orders. */
  async reportLink(id: string, reportId: string, actor: AuthUser, apiBaseUrl: string) {
    const order = await load(id, actor);
    if (actor.role !== 'admin' && order.paymentStatus !== 'paid') {
      throw AppError.forbidden('Reports are available once the order is paid');
    }
    const report = order.reports.find((r) => r._id.toString() === reportId);
    if (!report) throw AppError.notFound('Report not found');
    return storage.downloadLink(
      { key: report.storageKey, provider: report.provider },
      report.fileName,
      apiBaseUrl,
    );
  },

  /**
   * For a doctor seeing this person: their orders that have reports, newest first. `familyMemberId`
   * left out means the account holder.
   */
  withReports(patientId: string, familyMemberId?: string) {
    return LabOrderModel.find({
      patientId,
      'forPerson.memberId': familyMemberId ?? { $exists: false },
      status: { $ne: 'cancelled' },
      'reports.0': { $exists: true },
    })
      .sort({ date: -1, createdAt: -1 })
      .limit(50)
      .lean<LabOrder[]>()
      .exec();
  },

  countOpen: (branchId?: string) =>
    LabOrderModel.countDocuments({
      status: { $in: ['ordered', 'sample_collected', 'processing'] },
      ...(branchId && { branchId }),
    }).exec(),
};
