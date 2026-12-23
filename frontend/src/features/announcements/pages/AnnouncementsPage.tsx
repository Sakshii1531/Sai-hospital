import { ArrowDown, ArrowUp, ExternalLink, Eye, Megaphone, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { ActiveToggle, DataTable, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Badge, Button, Modal, PageHeader, SegmentedTabs, type BadgeTone } from '@/components/ui';
import { useEditor } from '@/hooks/use-editor';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Announcement } from '@/types/api';

import {
  useAdminAnnouncements,
  useDeleteAnnouncement,
  useReorderAnnouncements,
  useUpdateAnnouncement,
  type AnnouncementKind,
} from '../api';
import { AnnouncementForm } from '../components/AnnouncementForm';

const STATES: Record<Announcement['state'], { label: string; tone: BadgeTone }> = {
  live: { label: 'Live', tone: 'success' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  ended: { label: 'Ended', tone: 'neutral' },
  hidden: { label: 'Hidden', tone: 'neutral' },
};

const day = (d: string) => formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
const dates = (a: Announcement) =>
  a.startDate || a.endDate
    ? `${a.startDate ? day(a.startDate) : 'Now'} – ${a.endDate ? day(a.endDate) : 'no end'}`
    : 'Always';

/** Admin › Announcements & offers: notices for the strip under the header, and offer/camp cards. */
export function AnnouncementsPage() {
  const [kind, setKind] = useState<AnnouncementKind>('announcement');
  const query = useAdminAnnouncements(kind);
  const update = useUpdateAnnouncement();
  const reorder = useReorderAnnouncements();
  const editor = useEditor<Announcement>();
  const [viewing, setViewing] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState<Announcement | null>(null);
  const items = query.data?.items ?? [];
  const noun = kind === 'offer' ? 'offer' : 'announcement';

  const move = (index: number, by: -1 | 1) => {
    const ids = items.map((a) => a.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate({ kind, ids });
  };

  const columns: Column<Announcement>[] = [
    {
      header: 'Order',
      className: 'w-24',
      cell: (a) => {
        const index = items.indexOf(a);
        return (
          <div className="flex items-center gap-0.5 whitespace-nowrap">
            <Button
              size="sm"
              variant="ghost"
              className="px-1.5"
              aria-label={`Move “${a.title}” up`}
              disabled={index === 0 || reorder.isPending}
              onClick={() => move(index, -1)}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="px-1.5"
              aria-label={`Move “${a.title}” down`}
              disabled={index === items.length - 1 || reorder.isPending}
              onClick={() => move(index, 1)}
            >
              <ArrowDown className="size-4" aria-hidden="true" />
            </Button>
          </div>
        );
      },
    },
    {
      header: kind === 'offer' ? 'Offer' : 'Announcement',
      cell: (a) => (
        <div className="flex items-center gap-3">
          {a.imageUrl ? (
            <img
              src={mediaUrl(a.imageUrl)}
              alt=""
              className="aspect-[2/1] w-16 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
            />
          ) : (
            <span className="flex aspect-[2/1] w-16 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              {kind === 'offer' ? (
                <Tag className="size-4" aria-hidden="true" />
              ) : (
                <Megaphone className="size-4" aria-hidden="true" />
              )}
            </span>
          )}
          <div className="min-w-0 max-w-[260px]">
            <p className="flex items-center gap-2 font-medium text-slate-900">
              <span className="truncate">{a.title}</span>
              {a.badge && (
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  {a.badge}
                </span>
              )}
            </p>
            {a.description && <p className="truncate text-slate-500">{a.description}</p>}
            {a.ctaLink && (
              <p className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs text-brand-700">
                <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {a.ctaLabel ? `${a.ctaLabel} → ` : ''}
                  {a.ctaLink}
                </span>
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Branch',
      cell: (a) => <span className="whitespace-nowrap">{a.branch?.name ?? 'All branches'}</span>,
    },
    { header: 'Dates', cell: (a) => <span className="whitespace-nowrap">{dates(a)}</span> },
    {
      header: 'Status',
      cell: (a) => <Badge tone={STATES[a.state].tone}>{STATES[a.state].label}</Badge>,
    },
    {
      header: 'Active',
      cell: (a) => (
        <ActiveToggle
          active={a.isActive}
          name={a.title}
          onChange={(isActive) => update.mutate({ id: a.id, data: { isActive } })}
        />
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (a) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <Button size="sm" variant="ghost" className="px-2" onClick={() => setViewing(a)}>
            <Eye className="size-3.5" aria-hidden="true" />
            View
          </Button>
          <Button size="sm" variant="ghost" className="px-2" onClick={() => editor.openEdit(a)}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit
          </Button>
          <Button size="sm" variant="ghost" className="px-2" onClick={() => setDeleting(a)}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Announcements & offers"
        description="Announcements show in a slim strip under the header of the home page; offers and health camps show as cards. Items hide by themselves after their last day."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add {noun}
          </Button>
        }
      />
      <SegmentedTabs
        label="Type"
        tabs={[
          { value: 'announcement', label: 'Announcements', icon: Megaphone },
          { value: 'offer', label: 'Offers & camps', icon: Tag },
        ]}
        value={kind}
        onChange={setKind}
      />
      {reorder.isError && <Alert tone="error">{getErrorMessage(reorder.error)}</Alert>}
      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title={kind === 'offer' ? 'No offers yet' : 'No announcements yet'}
            description={
              kind === 'offer'
                ? 'Add a promotion or a health camp. The “Offers & camps” section appears on the home page while one is live.'
                : 'Add a notice or alert. The strip under the header appears on the home page while one is live.'
            }
          />
        }
      >
        {() => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Announcement', 'Offer']}
            rowKey={(a) => a.id}
            minWidth={820}
            dimmed={query.isPlaceholderData || reorder.isPending}
          />
        )}
      </QueryState>

      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={
          editor.item ? `Edit ${editor.item.kind === 'offer' ? 'offer' : 'announcement'}` : `Add ${noun}`
        }
        size="lg"
      >
        <AnnouncementForm
          key={editor.item?.id ?? `new-${kind}`}
          item={editor.item}
          kind={kind}
          onDone={editor.close}
        />
      </Modal>
      <ViewDialog
        item={viewing}
        onClose={() => setViewing(null)}
        onEdit={() => {
          if (!viewing) return;
          const item = viewing;
          setViewing(null);
          editor.openEdit(item);
        }}
      />
      <DeleteDialog item={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function ViewDialog({
  item,
  onClose,
  onEdit,
}: {
  item: Announcement | null;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      title={item?.kind === 'offer' ? 'Offer / camp details' : 'Announcement details'}
      size="lg"
    >
      {item && (
        <div className="space-y-4 text-sm">
          {item.imageUrl && (
            <img
              src={mediaUrl(item.imageUrl)}
              alt=""
              className="aspect-[2/1] w-full rounded-xl object-cover ring-1 ring-slate-200"
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={STATES[item.state].tone}>{STATES[item.state].label}</Badge>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              {item.kind === 'offer' ? 'Offer / camp' : 'Announcement'}
            </span>
            {item.badge && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                {item.badge}
              </span>
            )}
            <span className="ml-auto text-xs text-slate-500">{item.isActive ? 'Active' : 'Inactive'}</span>
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
            {item.description && (
              <p className="mt-1.5 whitespace-pre-line text-slate-600">{item.description}</p>
            )}
          </div>
          <dl className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-slate-500">Branch</dt>
              <dd className="mt-0.5 text-slate-900">{item.branch?.name ?? 'All branches'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Dates</dt>
              <dd className="mt-0.5 text-slate-900">{dates(item)}</dd>
            </div>
            {(item.ctaLabel || item.ctaLink) && (
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-500">Button</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 text-brand-700">
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {item.ctaLabel ? `${item.ctaLabel} → ` : ''}
                    {item.ctaLink}
                  </span>
                </dd>
              </div>
            )}
          </dl>
          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button onClick={onEdit}>
              <Pencil className="size-3.5" aria-hidden="true" />
              Edit
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function DeleteDialog({ item, onClose }: { item: Announcement | null; onClose: () => void }) {
  const remove = useDeleteAnnouncement();
  return (
    <Modal open={item !== null} onClose={onClose} title={`Delete “${item?.title ?? ''}”?`}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          It will be removed for good, with its picture. To take it down for now, switch off “Active” instead.
        </p>
        {remove.isError && <Alert tone="error">{getErrorMessage(remove.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            isLoading={remove.isPending}
            onClick={() =>
              item &&
              remove.mutate(item.id, {
                onSuccess: () => {
                  remove.reset();
                  onClose();
                },
              })
            }
          >
            Delete
          </Button>
        </div>
      </div>
    </Modal>
  );
}
