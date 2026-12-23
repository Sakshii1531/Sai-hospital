import { Pagination } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Button, PageHeader } from '@/components/ui';
import { useListParams } from '@/hooks/use-list-params';

import { useInbox, useMarkAllRead, useUnreadCount } from '../api';
import { MessageItem } from '../components/NotificationsBell';
import { PushCard } from '../components/PushCard';
import { useOpenMessage } from '../hooks';

/** Everyone's notifications: bookings, technician updates, reports, refunds. */
export function NotificationsPage() {
  const { page, set } = useListParams();
  const query = useInbox({ page, limit: 20 });
  const unread = useUnreadCount().data ?? 0;
  const markAll = useMarkAllRead();
  const open = useOpenMessage();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        actions={
          unread > 0 && (
            <Button
              variant="secondary"
              isLoading={markAll.isPending}
              onClick={() => markAll.mutate(undefined)}
            >
              Mark all read
            </Button>
          )
        }
      />
      <PushCard />
      <QueryState query={query} isEmpty={(d) => d.items.length === 0}>
        {({ items, meta }) => (
          <>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {items.map((m) => (
                <MessageItem key={m.id} m={m} onOpen={open} />
              ))}
            </div>
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="notifications" />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}
