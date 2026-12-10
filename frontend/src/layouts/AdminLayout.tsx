import { MessagesSquare } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';

import { usePermissions } from '@/features/auth';
import { useNewMessageAlert, useSupportUnread } from '@/features/support';
import { cn } from '@/lib/cn';

import { adminNav, navForPermissions } from './navigation';
import { PanelLayout } from './PanelLayout';

const SUPPORT_PATH = '/admin/support';

export function AdminLayout() {
  const navigate = useNavigate();
  const onSupport = useLocation().pathname.startsWith(SUPPORT_PATH);
  const { role, permissions, can } = usePermissions();
  const nav = navForPermissions(adminNav, permissions);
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

  const count = waiting ?? 0;
  return (
    <PanelLayout
      variant="admin"
      subtitle="Admin console"
      nav={nav}
      userCaption={role?.name}
      badges={{ [SUPPORT_PATH]: count }}
      headerActions={
        canSupport && (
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
        )
      }
    />
  );
}
