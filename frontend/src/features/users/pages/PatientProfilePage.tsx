import {
  ArrowLeft,
  CalendarDays,
  CreditCard,
  FlaskConical,
  HousePlus,
  IdCard,
  type LucideIcon,
} from 'lucide-react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';

import { DataTable, Pagination, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Avatar, Badge, PageHeader, SegmentedTabs, type BadgeTone } from '@/components/ui';
import { AppointmentStatusBadge, HomeVisitTag, useAppointments, VideoTag } from '@/features/appointments';
import { usePermissions } from '@/features/auth';
import { BookingStatusBadge, useHomeCollections, type HomeCollection } from '@/features/home-collection';
import { LabOrderStatusBadge, useLabOrders } from '@/features/lab-orders';
import { useMemberships } from '@/features/memberships';
import { PAYMENT_METHOD_LABEL, PaymentStatusBadge, usePayments } from '@/features/payments';
import { contactLine, formatCurrency, formatDate, formatMoment, formatTimeOfDay } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Appointment, LabOrder, Membership, Paginated, Payment, Permission } from '@/types/api';

import { useUser } from '../hooks/use-users';

type Tab = 'appointments' | 'lab' | 'home' | 'memberships' | 'payments';

const TABS: ReadonlyArray<{ value: Tab; label: string; icon: LucideIcon; permission: Permission }> = [
  { value: 'appointments', label: 'Appointments', icon: CalendarDays, permission: 'appointments.view' },
  { value: 'lab', label: 'Lab orders', icon: FlaskConical, permission: 'lab_orders.view' },
  { value: 'home', label: 'Home collections', icon: HousePlus, permission: 'home_collection.view' },
  { value: 'memberships', label: 'Memberships', icon: IdCard, permission: 'memberships.view' },
  { value: 'payments', label: 'Payments', icon: CreditCard, permission: 'payments.view' },
];

const PAGE_SIZE = 10;

const MEMBERSHIP_STATUS: Record<Membership['status'], { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'success' },
  upcoming: { label: 'Renewal, starts later', tone: 'info' },
  pending: { label: 'Awaiting payment', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

const PURPOSE: Record<Payment['purpose'], string> = {
  appointment: 'Appointment',
  membership: 'Membership',
  lab_order: 'Lab tests',
  home_collection: 'Home sample collection',
  home_visit: 'Home visit',
  combined: 'Visit and lab tests',
};

/** "For Ravi (child)" under a record booked for a family member. */
const ForMember = ({ member }: { member?: { name: string; relation: string } }) =>
  member ? (
    <p className="text-xs text-slate-500">
      For {member.name} ({member.relation})
    </p>
  ) : null;

const Ref = ({ children }: { children: ReactNode }) => (
  <span className="font-mono text-xs font-semibold whitespace-nowrap">{children}</span>
);

/**
 * Admin: everything about one patient in one place, their details and their full history of
 * appointments (hospital, video and home visits), lab orders, home sample collections, memberships
 * and payments. Each history shows only if the staff member's role may see it.
 */
export function PatientProfilePage() {
  const { id = '' } = useParams();
  const { can } = usePermissions();
  const user = useUser(id);
  const tabs = TABS.filter((t) => can(t.permission));
  const [chosen, setTab] = useState<Tab>();
  const tab = chosen ?? tabs[0]?.value;

  return (
    <div className="space-y-6">
      <Link
        to="/admin/patients"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Patients
      </Link>
      <QueryState query={user}>
        {(u) => (
          <>
            <PageHeader title={u.name} description={`Registered ${formatDate(u.createdAt)}`} />
            <section className="flex flex-col gap-5 rounded-lg border border-slate-200 bg-white p-5 sm:flex-row">
              <Avatar name={u.name} src={mediaUrl(u.photoUrl)} className="size-16 text-xl" />
              <dl className="grid flex-1 grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <Detail label="Contact">{contactLine(u) || '—'}</Detail>
                <Detail label="Account">
                  <Badge tone={u.isActive ? 'success' : 'neutral'}>
                    {u.isActive ? 'Active' : 'Disabled'}
                  </Badge>
                </Detail>
                <Detail label="Date of birth">{u.dateOfBirth ? formatDate(u.dateOfBirth) : '—'}</Detail>
                <Detail label="Gender">{u.gender ? capitalize(u.gender) : '—'}</Detail>
                <Detail label="Blood group">{u.bloodGroup ?? '—'}</Detail>
                <Detail label="Emergency contact">
                  {u.emergencyContactName
                    ? `${u.emergencyContactName}${u.emergencyContactPhone ? ` · ${u.emergencyContactPhone}` : ''}`
                    : '—'}
                </Detail>
                {u.address && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Detail label="Address">{u.address}</Detail>
                  </div>
                )}
              </dl>
            </section>
          </>
        )}
      </QueryState>

      {tab ? (
        <section className="space-y-4">
          <SegmentedTabs label="Patient history" tabs={tabs} value={tab} onChange={setTab} />
          {tab === 'appointments' && <Appointments patientId={id} />}
          {tab === 'lab' && <LabOrders patientId={id} />}
          {tab === 'home' && <HomeCollections patientId={id} />}
          {tab === 'memberships' && <Memberships patientId={id} />}
          {tab === 'payments' && <Payments patientId={id} />}
        </section>
      ) : (
        <p className="text-sm text-slate-500">Your role doesn't include any of this patient's history.</p>
      )}
    </div>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-slate-800">{children}</dd>
    </div>
  );
}

/** A page of one history, newest first, with its own paging. */
function History<T extends { id: string }>({
  query,
  columns,
  noun,
  phoneColumns,
  onPage,
  more,
}: {
  query: UseQueryResult<Paginated<T>>;
  columns: Column<T>[];
  noun: string;
  phoneColumns: string[];
  onPage: (page: number) => void;
  /** Where the full list, filtered to this patient, is managed. */
  more?: { to: string; label: string };
}) {
  return (
    <QueryState
      query={query}
      isEmpty={(d) => d.items.length === 0}
      empty={<EmptyState title={`No ${noun} yet`} />}
    >
      {({ items, meta }) => (
        <div className="space-y-2">
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(r) => r.id}
            phoneColumns={phoneColumns}
            minWidth={680}
            dimmed={query.isPlaceholderData}
            footer={
              meta.totalPages > 1 ? <Pagination meta={meta} onPageChange={onPage} noun={noun} /> : undefined
            }
          />
          {more && (
            <Link to={more.to} className="inline-block text-sm font-semibold">
              {more.label}
            </Link>
          )}
        </div>
      )}
    </QueryState>
  );
}

function Appointments({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1);
  const query = useAppointments({ page, limit: PAGE_SIZE, patientId });
  const columns: Column<Appointment>[] = [
    { header: 'Booking', cell: (a) => <Ref>{a.bookingNo}</Ref> },
    {
      header: 'When',
      cell: (a) => (
        <span className="whitespace-nowrap">
          {formatDate(a.date)} · {formatTimeOfDay(a.time)}
        </span>
      ),
    },
    {
      header: 'Doctor',
      cell: (a) => (
        <>
          <p className="font-medium">{a.doctor.name}</p>
          <p className="text-xs text-slate-500">
            {a.department.name} · {a.branch.name}
          </p>
          <ForMember member={a.forMember} />
        </>
      ),
    },
    {
      header: 'Type',
      cell: (a) =>
        a.mode === 'video' ? <VideoTag /> : a.mode === 'home_visit' ? <HomeVisitTag /> : 'Hospital visit',
    },
    { header: 'Fee', cell: (a) => <span className="tabular">{formatCurrency(a.fee)}</span> },
    { header: 'Status', cell: (a) => <AppointmentStatusBadge appointment={a} /> },
  ];
  return (
    <History
      query={query}
      columns={columns}
      noun="appointments"
      phoneColumns={['When', 'Doctor']}
      onPage={setPage}
      more={{ to: `/admin/appointments?patientId=${patientId}`, label: 'Open in Appointments' }}
    />
  );
}

function LabOrders({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1);
  const query = useLabOrders({ page, limit: PAGE_SIZE, patientId });
  const columns: Column<LabOrder>[] = [
    { header: 'Order', cell: (o) => <Ref>{o.orderNo}</Ref> },
    { header: 'Date', cell: (o) => <span className="whitespace-nowrap">{formatDate(o.date)}</span> },
    {
      header: 'Tests',
      cell: (o) => (
        <div className="max-w-xs">
          <p>{o.items.map((i) => i.name).join(', ')}</p>
          <p className="text-xs text-slate-500">
            {o.branch.name}
            {o.fromHomeCollection && ' · from home collection'}
          </p>
          <ForMember member={o.forMember} />
        </div>
      ),
    },
    { header: 'Total', cell: (o) => <span className="tabular">{formatCurrency(o.total)}</span> },
    { header: 'Status', cell: (o) => <LabOrderStatusBadge status={o.status} /> },
  ];
  return (
    <History
      query={query}
      columns={columns}
      noun="lab orders"
      phoneColumns={['Date', 'Status']}
      onPage={setPage}
      more={{ to: `/admin/lab-orders?patientId=${patientId}`, label: 'Open in Lab orders' }}
    />
  );
}

function HomeCollections({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1);
  const query = useHomeCollections({ page, limit: PAGE_SIZE, patientId });
  const columns: Column<HomeCollection>[] = [
    {
      header: 'Booking',
      cell: (b) => (
        <Link to={`/admin/home-collections/${b.id}`}>
          <Ref>{b.bookingNo}</Ref>
        </Link>
      ),
    },
    {
      header: 'Slot',
      cell: (b) => (
        <span className="whitespace-nowrap">
          {formatDate(b.date)} · {formatTimeOfDay(b.slot.start)}
        </span>
      ),
    },
    {
      header: 'Tests',
      cell: (b) => (
        <div className="max-w-xs">
          <p>{b.items.map((i) => i.name).join(', ')}</p>
          <ForMember member={b.forMember} />
        </div>
      ),
    },
    { header: 'Total', cell: (b) => <span className="tabular">{formatCurrency(b.pricing.total)}</span> },
    { header: 'Status', cell: (b) => <BookingStatusBadge status={b.status} /> },
  ];
  return (
    <History
      query={query}
      columns={columns}
      noun="home collections"
      phoneColumns={['Slot', 'Status']}
      onPage={setPage}
    />
  );
}

function Memberships({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1);
  const query = useMemberships({ page, limit: PAGE_SIZE, patientId });
  const columns: Column<Membership>[] = [
    { header: 'Member ID', cell: (m) => <Ref>{m.memberNo ?? '—'}</Ref> },
    { header: 'Plan', cell: (m) => m.plan.name },
    {
      header: 'Valid',
      cell: (m) => (m.startsAt && m.endsAt ? `${formatDate(m.startsAt)} – ${formatDate(m.endsAt)}` : '—'),
    },
    { header: 'Price', cell: (m) => <span className="tabular">{formatCurrency(m.price)}</span> },
    { header: 'Sold', cell: (m) => (m.soldBy === 'admin' ? 'At counter' : 'Online') },
    {
      header: 'Status',
      cell: (m) => <Badge tone={MEMBERSHIP_STATUS[m.status].tone}>{MEMBERSHIP_STATUS[m.status].label}</Badge>,
    },
  ];
  return (
    <History
      query={query}
      columns={columns}
      noun="memberships"
      phoneColumns={['Plan', 'Status']}
      onPage={setPage}
    />
  );
}

function Payments({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1);
  const query = usePayments({ page, limit: PAGE_SIZE, patientId });
  const columns: Column<Payment>[] = [
    { header: 'Receipt', cell: (p) => <Ref>{p.receiptNo ?? '—'}</Ref> },
    {
      header: 'Date',
      cell: (p) => <span className="text-xs whitespace-nowrap">{formatMoment(p.paidAt ?? p.createdAt)}</span>,
    },
    {
      header: 'For',
      cell: (p) => (
        <div className="max-w-xs">
          <p>{PURPOSE[p.purpose]}</p>
          {p.description && <p className="text-xs text-slate-500">{p.description}</p>}
        </div>
      ),
    },
    { header: 'Method', cell: (p) => PAYMENT_METHOD_LABEL[p.method] },
    {
      header: 'Amount',
      cell: (p) => (
        <>
          <span className="tabular">{formatCurrency(p.amount)}</span>
          {Boolean(p.refundedAmount) && (
            <p className="text-xs text-slate-500">{formatCurrency(p.refundedAmount!)} refunded</p>
          )}
        </>
      ),
    },
    { header: 'Status', cell: (p) => <PaymentStatusBadge status={p.status} /> },
  ];
  return (
    <History
      query={query}
      columns={columns}
      noun="payments"
      phoneColumns={['For', 'Amount']}
      onPage={setPage}
    />
  );
}
