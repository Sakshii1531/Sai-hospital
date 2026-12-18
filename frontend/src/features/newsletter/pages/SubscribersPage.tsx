import { Trash2 } from 'lucide-react';

import { DataTable, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, PageHeader } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate } from '@/lib/format';

import { useRemoveSubscriber, useSubscribers, type Subscriber } from '../api';

/** Admin: email addresses collected by the website footer's newsletter form. */
export function SubscribersPage() {
  const { page, get, set } = useListParams();
  const query = useSubscribers({ page, limit: 20, search: orUndefined(get('search')) });
  const remove = useRemoveSubscriber();

  const columns: Column<Subscriber>[] = [
    { header: 'Email', cell: (s) => <span className="font-medium">{s.email}</span> },
    {
      header: 'Signed up',
      cell: (s) => <span className="text-slate-600">{formatDate(s.createdAt, { dateStyle: 'medium' })}</span>,
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (s) => (
        <Button
          size="sm"
          variant="ghost"
          disabled={remove.isPending}
          onClick={() => {
            if (window.confirm(`Remove ${s.email} from the newsletter list?`)) remove.mutate(s.id);
          }}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          Remove
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Newsletter"
        description="People who signed up in the website footer for health tips and offers."
      />
      {remove.isError && <Alert tone="error">{getErrorMessage(remove.error)}</Alert>}
      <SearchInput value={get('search')} onChange={(search) => set({ search })} placeholder="Search email" />
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No subscribers yet" />}
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Email']}
            rowKey={(s) => s.id}
            minWidth={480}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="subscribers" />}
          />
        )}
      </QueryState>
    </div>
  );
}
