import { AppError } from '../../core/errors.js';
import { hospitalDayRange, hospitalTimeOf, hospitalToday } from '../../core/time/hospital-time.js';
import { membershipStatus } from '../memberships/index.js';
import { paymentService } from '../payments/index.js';
import { toCsv } from './csv.js';
import { reportsRepository, type Range } from './reports.repository.js';
import type { ExportDataset, ReportQuery, ReportSummaryDto } from './reports.validators.js';

/** Most rows in one CSV export; narrow the dates for more. */
export const EXPORT_ROW_LIMIT = 50_000;
const DEFAULT_DAYS = 30;

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

function toRange({ from, to, branchId }: ReportQuery): Range {
  const end = to ?? (from ? addDays(from, DEFAULT_DAYS - 1) : hospitalToday());
  const start = from ?? addDays(end, -(DEFAULT_DAYS - 1));
  return {
    from: start,
    to: end,
    start: hospitalDayRange(start).start,
    end: hospitalDayRange(end).end,
    ...(branchId && { branchId }),
  };
}

function days(from: string, to: string) {
  const list: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) list.push(d);
  return list;
}

const tally = <K extends string>(
  keys: readonly K[],
  rows: { _id: string; count: number; total: number }[],
  field: 'count' | 'total',
) =>
  Object.fromEntries(keys.map((k) => [k, rows.find((r) => r._id === k)?.[field] ?? 0])) as Record<K, number>;

type Named = { name?: string; email?: string; phone?: string } | null | undefined;
const name = (ref: unknown) => (ref as Named)?.name ?? '';
const email = (ref: unknown) => (ref as Named)?.email ?? '';
const label = (value: string) => value.replaceAll('_', ' ');

export const reportsService = {
  async summary(query: ReportQuery): Promise<ReportSummaryDto> {
    const r = toRange(query);
    const [revenue, refunded, visits, lab, newPatients] = await Promise.all([
      reportsRepository.revenue(r),
      paymentService.refunded({ from: r.start, to: r.end, branchId: r.branchId }),
      reportsRepository.visits(r),
      reportsRepository.labOrders(r),
      reportsRepository.newPatients(r),
    ]);
    // Missed (and later expired) hospital visits are "did not come", like a video no-show.
    const didNotCome = new Set(['no_show', 'missed', 'expired']);
    const statusRows = visits.byStatus.map((r) => ({ ...r, _id: didNotCome.has(r._id) ? 'no_show' : r._id }));
    const byStatus = tally(
      ['booked', 'checked_in', 'completed', 'cancelled', 'no_show'] as const,
      [...new Set(statusRows.map((r) => r._id))].map((_id) => ({
        _id,
        count: statusRows.filter((r) => r._id === _id).reduce((sum, r) => sum + r.count, 0),
        total: 0,
      })),
      'count',
    );
    const revenueByDay = new Map(revenue.daily.map((d) => [d._id, d.total]));
    const visitsByDay = new Map(visits.daily.map((d) => [d._id, d.count]));
    const byPurpose = tally(
      ['appointment', 'home_visit', 'lab_order', 'home_collection', 'membership'] as const,
      revenue.byPurpose,
      'total',
    );

    const received = Object.values(byPurpose).reduce((a, b) => a + b, 0);

    return {
      from: r.from,
      to: r.to,
      revenue: {
        total: received,
        refunded,
        net: received - refunded,
        // Payments, not items: a combined payment is one payment.
        count: revenue.byMethod.reduce((a, b) => a + b.count, 0),
        byPurpose,
        byMethod: tally(['online', 'cash', 'card', 'upi'] as const, revenue.byMethod, 'total'),
      },
      visits: { total: Object.values(byStatus).reduce((a, b) => a + b, 0) - byStatus.cancelled, byStatus },
      newPatients,
      labOrders: { total: lab.count, billed: lab.billed },
      daily: days(r.from, r.to).map((date) => ({
        date,
        revenue: revenueByDay.get(date) ?? 0,
        visits: visitsByDay.get(date) ?? 0,
      })),
      byDepartment: visits.byDepartment.map((d) => ({
        id: d._id.toString(),
        name: d.name,
        visits: d.visits,
        completed: d.completed,
      })),
      topDoctors: visits.byDoctor.map((d) => ({
        id: d._id.toString(),
        name: d.name,
        department: d.department,
        visits: d.visits,
        completed: d.completed,
        noShow: d.noShow,
        feesCollected: d.feesCollected,
      })),
      topTests: lab.topTests.map((t) => ({ name: t._id, orders: t.orders, amount: t.amount })),
    };
  },

  /** A dataset for the range as CSV, with its download file name. */
  async exportCsv(dataset: ExportDataset, query: ReportQuery) {
    const r = toRange(query);
    const fileName = `${dataset.replace('_', '-')}_${r.from}_to_${r.to}.csv`;
    const limit = EXPORT_ROW_LIMIT + 1;
    let header: string[];
    let rows: unknown[][];

    switch (dataset) {
      case 'appointments': {
        const items = await reportsRepository.appointments(r, limit);
        header = [
          'Date',
          'Time',
          'Token',
          'Patient',
          'Patient email',
          'Patient phone',
          'Visit for',
          'Doctor',
          'Department',
          'Branch',
          'Status',
          'Fee (INR)',
          'Membership discount (INR)',
          'Payment',
          'Booked by',
          'Booked on',
        ];
        rows = items.map((a) => [
          a.date,
          hospitalTimeOf(a.startsAt),
          a.token,
          name(a.patientId),
          email(a.patientId),
          (a.patientId as Named)?.phone ?? '',
          a.forPerson ? `${a.forPerson.name} (${a.forPerson.relation})` : 'Self',
          name(a.doctorId),
          name(a.departmentId),
          name(a.branchId),
          label(a.status),
          a.fee,
          a.discount ?? 0,
          a.paymentStatus,
          a.bookedBy,
          a.createdAt,
        ]);
        break;
      }
      case 'payments': {
        const items = await reportsRepository.payments(r, limit);
        header = [
          'Receipt no.',
          'Paid at',
          'Patient',
          'Patient email',
          'For',
          'Description',
          'Branch',
          'Method',
          'Amount (INR)',
          'Status',
          'Transaction id',
          'Recorded by',
          'Note',
        ];
        rows = items.map((p) => [
          p.receiptNo,
          p.paidAt,
          name(p.patientId),
          email(p.patientId),
          label(p.purpose),
          p.description,
          name(p.branchId),
          p.method,
          p.amount,
          label(p.status),
          p.razorpayPaymentId ?? '',
          name(p.recordedBy),
          p.note ?? '',
        ]);
        break;
      }
      case 'lab_orders': {
        const items = await reportsRepository.labOrderRows(r, limit);
        header = [
          'Order no.',
          'Visit date',
          'Patient',
          'Patient email',
          'Tests for',
          'Branch',
          'Tests',
          'Subtotal (INR)',
          'Discount (INR)',
          'Total (INR)',
          'Status',
          'Payment',
          'Ordered on',
        ];
        rows = items.map((o) => [
          o.orderNo,
          o.date,
          name(o.patientId),
          email(o.patientId),
          o.forPerson ? `${o.forPerson.name} (${o.forPerson.relation})` : 'Self',
          name(o.branchId),
          o.items.map((i) => (i.cancelledAt ? `${i.name} (cancelled)` : i.name)).join('; '),
          o.subtotal,
          o.discount,
          o.total,
          label(o.status),
          o.paymentStatus,
          o.createdAt,
        ]);
        break;
      }
      case 'memberships': {
        const items = await reportsRepository.membershipSales(r, limit);
        header = [
          'Sold on',
          'Receipt no.',
          'Member ID',
          'Patient',
          'Patient email',
          'Patient phone',
          'Plan',
          'Renewal',
          'Price (INR)',
          'Paid (INR)',
          'Method',
          'Sold',
          'Sold by',
          'Valid from',
          'Valid until',
          'Status',
          'Refunded (INR)',
        ];
        rows = items.map(({ payment: p, membership: m }) => [
          p.paidAt,
          p.receiptNo,
          m?.memberNo ?? '',
          name(p.patientId),
          email(p.patientId),
          (p.patientId as Named)?.phone ?? '',
          m?.name ?? p.description,
          m?.renewalOf ? 'yes' : 'no',
          m?.price ?? '',
          p.amount,
          p.method,
          m?.soldBy === 'admin' ? 'At counter' : 'Online',
          name(p.recordedBy),
          m?.startsAt ? hospitalToday(m.startsAt) : '',
          m?.endsAt ? hospitalToday(m.endsAt) : '',
          m ? label(membershipStatus(m)) : '',
          m?.refundAmount ?? 0,
        ]);
        break;
      }
      case 'patients': {
        const items = await reportsRepository.patients(r, limit);
        header = [
          'Name',
          'Email',
          'Phone',
          'Gender',
          'Date of birth',
          'Blood group',
          'Registered on',
          'Active',
        ];
        rows = items.map((u) => [
          u.name,
          u.email,
          u.phone ?? '',
          u.gender ?? '',
          u.dateOfBirth ?? '',
          u.bloodGroup ?? '',
          u.createdAt,
          u.isActive ? 'yes' : 'no',
        ]);
        break;
      }
    }

    if (rows.length > EXPORT_ROW_LIMIT) {
      throw AppError.badRequest(
        `More than ${EXPORT_ROW_LIMIT.toLocaleString('en-IN')} rows: pick a shorter date range`,
      );
    }
    return { fileName, csv: toCsv(header, rows) };
  },
};
