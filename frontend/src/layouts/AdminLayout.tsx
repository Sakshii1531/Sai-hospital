import { Building2, MessagesSquare } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';

import { useMissedAppointments, useMyDay } from '@/features/appointments';
import { usePermissions } from '@/features/auth';
import { useDeskBranches } from '@/features/front-desk';
import { NotificationsBell } from '@/features/inbox';
import { useNewMessageAlert, useSupportUnread } from '@/features/support';
import { useConsultations, useMyDoctor } from '@/features/teleconsult';
import { cn } from '@/lib/cn';

import { ADMIN_NOTIFICATIONS_PATH, adminNav, navForPermissions, type NavItem } from './navigation';
import { PanelLayout } from './PanelLayout';

const SUPPORT_PATH = '/admin/support';
const MY_PATIENTS_PATH = '/admin/my-patients';
const APPOINTMENTS_PATH = '/admin/appointments';
const CONSULTATIONS_PATH = '/admin/consultations';
const FRONT_DESK_PATH = '/admin/front-desk';

export function AdminLayout() {
  const navigate = useNavigate();
  const onSupport = useLocation().pathname.startsWith(SUPPORT_PATH);
  const { role, permissions, can, canAny } = usePermissions();
  const myDay = useMyDay(undefined, { enabled: canAny('appointments.view', 'teleconsult.conduct') }).data;
  // Front desk opens out into the branches the account may work: every one for a Super Admin, only
  // its own for the reception. Each shows today's bookings there, kept live.
  const deskBranches = useDeskBranches({ enabled: can('front_desk.use') }).data;
  const nav = navForPermissions(adminNav, permissions, { isDoctor: Boolean(myDay?.doctor) }).map(
    (item): NavItem =>
      item.to === FRONT_DESK_PATH && deskBranches?.length
        ? {
            ...item,
            children: deskBranches.map((b) => ({
              to: `${FRONT_DESK_PATH}/${b.id}`,
              label: b.name,
              crumb: `Front desk — ${b.name}`,
              icon: Building2,
              keywords: 'front desk reception branch',
              countLabel: 'booked today',
            })),
          }
        : item,
  );
  const canSupport = can('support.manage');
  const unread = useSupportUnread(canSupport).data;
  const waiting = unread?.conversations;

  // Patients and website visitors writing in: tab title count + a system notification for
  // every new message (not just new conversations).
  useNewMessageAlert({
    key: 'support-inbox',
    count: unread?.messages,
    title: 'New support chat message',
    body:
      waiting === 1
        ? '1 conversation is waiting for a reply.'
        : `${waiting ?? 0} conversations are waiting for a reply.`,
    onClick: () => navigate(SUPPORT_PATH),
  });

  // Patients who missed their slot and can still come in: a badge on Appointments, and a system
  // notification each time someone new joins the call list.
  const missed = useMissedAppointments({}, { enabled: can('appointments.view') }).data?.total;
  useNewMessageAlert({
    key: 'missed-appointments',
    count: missed,
    title: 'Missed appointment',
    body:
      missed === 1
        ? '1 patient missed their appointment and can still come in. Call them.'
        : `${missed ?? 0} patients missed their appointment and can still come in. Call them.`,
    onClick: () => navigate(APPOINTMENTS_PATH),
  });

  // A doctor's account: their patients who checked in and are waiting. A badge on My patients, and
  // a system notification each time another one checks in.
  const arrived = myDay?.board?.summary.arrived;
  useNewMessageAlert({
    key: 'my-patients',
    count: arrived,
    title: 'Patient checked in',
    body: arrived === 1 ? '1 patient is waiting for you.' : `${arrived ?? 0} patients are waiting for you.`,
    onClick: () => navigate(MY_PATIENTS_PATH),
  });

  // A doctor's account: patients of theirs in the video waiting room. A badge on Video
  // consultations, and a system notification each time another one comes in.
  const myDoctor = useMyDoctor({ enabled: can('teleconsult.conduct') }).data?.doctor;
  const inWaitingRoom = useConsultations(
    { page: 1, limit: 1, status: 'waiting', doctorId: myDoctor?.id },
    { enabled: Boolean(myDoctor), refetchInterval: 15_000 },
  ).data?.meta.total;
  useNewMessageAlert({
    key: 'video-waiting-room',
    count: inWaitingRoom,
    title: 'Patient in the waiting room',
    body:
      inWaitingRoom === 1
        ? 'A patient is waiting for their video consultation.'
        : `${inWaitingRoom ?? 0} patients are waiting for their video consultation.`,
    onClick: () => navigate(myDoctor ? `${CONSULTATIONS_PATH}?status=waiting` : CONSULTATIONS_PATH),
  });

  const count = waiting ?? 0;
  return (
    <PanelLayout
      variant="admin"
      subtitle="Admin console"
      nav={nav}
      userCaption={role?.name}
      badges={{
        [MY_PATIENTS_PATH]: arrived ?? 0,
        [SUPPORT_PATH]: count,
        [APPOINTMENTS_PATH]: missed ?? 0,
        [CONSULTATIONS_PATH]: inWaitingRoom ?? 0,
        ...Object.fromEntries((deskBranches ?? []).map((b) => [`${FRONT_DESK_PATH}/${b.id}`, b.today])),
      }}
      headerActions={
        <>
          <NotificationsBell allPath={ADMIN_NOTIFICATIONS_PATH} />
          {canSupport && (
            <Link
              to={SUPPORT_PATH}
              title="Support chat"
              aria-label={count ? `Support chat, ${count} waiting for a reply` : 'Support chat'}
              className={cn(
                'relative inline-flex size-8 items-center justify-center rounded-md hover:bg-slate-100 hover:text-slate-900',
                onSupport ? 'text-brand-600' : 'text-slate-500',
              )}
            >
              <MessagesSquare className="size-4" aria-hidden="true" />
              {count > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-white">
                  {count > 9 ? '9+' : count}
                </span>
              )}
            </Link>
          )}
        </>
      }
    />
  );
}
