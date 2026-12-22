import { Bell } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Button, Spinner } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';

import { useInbox, useMarkAllRead, useUnreadCount, type InboxMessage } from '../api';
import { useOpenMessage } from '../hooks';

export function MessageItem({ m, onOpen }: { m: InboxMessage; onOpen: (m: InboxMessage) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(m)}
      className={cn('block w-full px-4 py-3 text-left hover:bg-slate-50', !m.read && 'bg-brand-50/50')}
    >
      <span className="flex items-start gap-2">
        {!m.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
        <span className="min-w-0">
          <span className="block text-sm font-medium text-slate-900">{m.title}</span>
          <span className="block text-sm text-slate-600">{m.body}</span>
          <span className="mt-0.5 block text-xs text-slate-400">
            {formatDate(m.createdAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </span>
        </span>
      </span>
    </button>
  );
}

/**
 * Header bell: unread count, and the latest messages in a dropdown. `allPath`: the page with all of
 * them (the patient's, or the admin panel's).
 */
export function NotificationsBell({
  className,
  allPath = '/my-notifications',
}: {
  className?: string;
  allPath?: string;
}) {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount().data ?? 0;
  const list = useInbox({ page: 1, limit: 8 }, open);
  const markAll = useMarkAllRead();
  const openMessage = useOpenMessage(() => setOpen(false));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={box} className={cn('relative', className)}>
      <button
        type="button"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative inline-flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
      >
        <Bell className="size-4" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden overscroll-contain rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold text-slate-900">Notifications</p>
            {unread > 0 && (
              <Button
                size="sm"
                variant="ghost"
                isLoading={markAll.isPending}
                onClick={() => markAll.mutate(undefined)}
              >
                Mark all read
              </Button>
            )}
          </div>
          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto overscroll-contain">
            {list.isPending ? (
              <div className="p-4">
                <Spinner className="size-5 text-brand-600" />
              </div>
            ) : list.isError && !list.data ? (
              // Never an empty box: say it didn't load, and let them try again.
              <div className="space-y-2 p-4 text-sm" role="alert">
                <p className="text-slate-600">Couldn't load your notifications.</p>
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={list.isFetching}
                  onClick={() => void list.refetch()}
                >
                  Try again
                </Button>
              </div>
            ) : !list.data?.items.length ? (
              <p className="p-4 text-sm text-slate-500">No notifications yet.</p>
            ) : (
              list.data.items.map((m) => <MessageItem key={m.id} m={m} onOpen={openMessage} />)
            )}
          </div>
          <Link
            to={allPath}
            onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-medium text-brand-700 hover:bg-slate-50"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
