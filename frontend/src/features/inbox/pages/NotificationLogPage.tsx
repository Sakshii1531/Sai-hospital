import { RotateCw } from 'lucide-react';

import { DataTable, FilterSelect, Pagination, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Badge, Button, PageHeader, type BadgeTone } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { formatMoment } from '@/lib/format';

import { useDeliveries, useRetryDelivery, type DeliveriesQuery, type InboxDelivery } from '../api';

type Status = NonNullable<DeliveriesQuery['status']>;
type Channel = InboxDelivery['deliveries'][number]['channel'];

const STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  failed: { label: 'Failed', tone: 'danger' },
  sent: { label: 'Sent', tone: 'success' },
  pending: { label: 'Sending', tone: 'info' },
  skipped: { label: 'Skipped', tone: 'neutral' },
};

const CHANNEL: Record<Channel, string> = {
  in_app: 'In app',
  email: 'Email',
  push: 'Phone / browser',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
};

/** The first part of a message's event: what it was about. */
const TOPICS = [
  { value: 'appointment', label: 'Hospital appointments' },
  { value: 'teleconsult', label: 'Video consultations' },
  { value: 'home_visit', label: 'Home visits' },
  { value: 'home_collection', label: 'Home sample collection' },
  { value: 'lab_order', label: 'Lab orders & reports' },
  { value: 'membership', label: 'Memberships' },
  { value: 'visit', label: 'Visits' },
];
const topicLabel = (event: string) =>
  TOPICS.find((t) => event.startsWith(`${t.value}.`))?.label ?? event.split('.')[0];

/**
 * Admin: the email, phone and browser notifications sent to patients, and why any failed or were
 * skipped (e.g. no email address, or no SMS provider). Failed ones can be sent again.
 */
export function NotificationLogPage() {
  const { page, get, set } = useListParams();
  const status = (orUndefined(get('status')) as Status | undefined) ?? 'failed';
  const channel = orUndefined(get('channel')) as DeliveriesQuery['channel'];
  const query = useDeliveries({ page, limit: 25, status, channel, topic: orUndefined(get('topic')) });
  const retry = useRetryDelivery();

  const columns: Column<InboxDelivery>[] = [
    {
      header: 'When',
      cell: (m) => (
        <span className="text-xs whitespace-nowrap text-slate-600">{formatMoment(m.createdAt)}</span>
      ),
    },
    {
      header: 'Patient',
      cell: (m) =>
        m.user.id ? (
          <>
            <p className="font-medium">{m.user.name}</p>
            <p className="text-xs text-slate-500">{m.user.email}</p>
          </>
        ) : (
          <span className="text-slate-400">Account deleted</span>
        ),
    },
    {
      header: 'Message',
      cell: (m) => (
        <div className="max-w-sm">
          <p className="font-medium">{m.title}</p>
          <p className="line-clamp-2 text-xs text-slate-500">{m.body}</p>
          <p className="mt-1 text-[11px] text-slate-400">{topicLabel(m.event)}</p>
        </div>
      ),
    },
    {
      header: 'Channels',
      cell: (m) => (
        <ul className="space-y-1.5">
          {m.deliveries
            .filter((d) => d.channel !== 'in_app')
            .map((d) => (
              <li key={d.channel} className="text-xs">
                <span className="inline-flex items-center gap-2">
                  <span className="w-24 font-medium text-slate-700">{CHANNEL[d.channel]}</span>
                  <Badge tone={STATUS[d.status].tone}>{STATUS[d.status].label}</Badge>
                  {d.attempts > 1 && <span className="text-slate-400">{d.attempts} tries</span>}
                </span>
                {d.error && <p className="mt-0.5 max-w-xs text-slate-500">{d.error}</p>}
              </li>
            ))}
        </ul>
      ),
    },
    {
      header: '',
      cell: (m) =>
        m.deliveries.some((d) => d.status === 'failed') && (
          <Button
            size="sm"
            variant="secondary"
            isLoading={retry.isPending && retry.variables === m.id}
            onClick={() => retry.mutate(m.id)}
          >
            <RotateCw className="size-3.5" aria-hidden="true" />
            Retry
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notification log"
        description="Emails and phone notifications sent to patients. Every message is also kept in the patient's in-app notifications. SMS and WhatsApp show as skipped until a provider is connected."
      />
      {retry.isError && <Alert tone="error">{getErrorMessage(retry.error)}</Alert>}
      <div className="filter-bar flex flex-wrap gap-2">
        <FilterSelect
          label="Failed"
          value={status === 'failed' ? '' : status}
          onChange={(value) => set({ status: value })}
          options={(['sent', 'skipped', 'pending'] as const).map((s) => ({
            value: s,
            label: STATUS[s].label,
          }))}
        />
        <FilterSelect
          label="All channels"
          value={get('channel')}
          onChange={(value) => set({ channel: value })}
          options={(['email', 'push', 'sms', 'whatsapp'] as const).map((c) => ({
            value: c,
            label: CHANNEL[c],
          }))}
        />
        <FilterSelect
          label="All topics"
          value={get('topic')}
          onChange={(value) => set({ topic: value })}
          options={TOPICS}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title={
              status === 'failed'
                ? 'Nothing has failed'
                : `No ${STATUS[status].label.toLowerCase()} notifications`
            }
            description={
              status === 'failed'
                ? 'Every email and phone notification went out, or was skipped for a reason shown under the other filters.'
                : 'Try another channel or topic.'
            }
          />
        }
      >
        {({ items, meta }) => (
          <>
            <DataTable
              columns={columns}
              rows={items}
              phoneColumns={['Patient', 'Message']}
              rowKey={(m) => m.id}
            />
            {meta.totalPages > 1 && (
              <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="notifications" />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}
