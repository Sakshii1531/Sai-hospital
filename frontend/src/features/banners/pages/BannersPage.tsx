import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { ActiveToggle, DataTable, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, Modal, PageHeader, Switch } from '@/components/ui';
import { useEditor } from '@/hooks/use-editor';
import { getErrorMessage } from '@/lib/api-error';
import { mediaUrl } from '@/lib/media';
import type { Banner } from '@/types/api';

import { useBanners, useDeleteBanner, useReorderBanners, useUpdateBanner } from '../api';
import { BannerForm } from '../components/BannerForm';

/** Banners are a short list; one page holds them all. */
const ALL = { page: 1, limit: 100 } as const;

const nameOf = (b: Banner, index: number) => b.title ?? `Banner ${index + 1}`;

/** Admin › Home banners: the home page's slides, on phones and tablets and (per banner) on desktop. */
export function BannersPage() {
  const query = useBanners(ALL);
  const update = useUpdateBanner();
  const reorder = useReorderBanners();
  const editor = useEditor<Banner>();
  const [deleting, setDeleting] = useState<Banner | null>(null);
  const items = query.data?.items ?? [];

  const move = (index: number, by: -1 | 1) => {
    const ids = items.map((b) => b.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate(ids);
  };

  const columns: Column<Banner>[] = [
    {
      header: 'Order',
      className: 'w-24',
      cell: (b) => {
        const index = items.indexOf(b);
        return (
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move “${nameOf(b, index)}” up`}
              disabled={index === 0 || reorder.isPending}
              onClick={() => move(index, -1)}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move “${nameOf(b, index)}” down`}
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
      header: 'Banner',
      cell: (b) => (
        <div className="flex items-center gap-4">
          <img
            src={mediaUrl(b.imageUrl)}
            alt=""
            className="aspect-[2/1] w-24 lg:w-40 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
          />
          <div className="min-w-0 max-w-sm">
            <p className="truncate font-medium text-slate-900">
              {b.title ?? <span className="text-slate-400">No title</span>}
            </p>
            {b.subtitle && <p className="truncate text-slate-500">{b.subtitle}</p>}
            {b.link && (
              <p className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs text-brand-700">
                <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{b.link}</span>
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Live',
      cell: (b) => (
        <ActiveToggle
          active={b.isActive}
          name={nameOf(b, items.indexOf(b))}
          onChange={(isActive) => update.mutate({ id: b.id, data: { isActive } })}
        />
      ),
    },
    {
      header: 'On desktop',
      cell: (b) => (
        <div className="flex items-center gap-2">
          <Switch
            checked={b.showOnDesktop}
            onChange={(showOnDesktop) => update.mutate({ id: b.id, data: { showOnDesktop } })}
            label={`${nameOf(b, items.indexOf(b))} on desktop`}
          />
          <span className="text-xs font-medium text-slate-600">{b.showOnDesktop ? 'Shown' : 'Hidden'}</span>
        </div>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (b) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => editor.openEdit(b)}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDeleting(b)}>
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
        title="Home banners"
        description="Slides on the home page, in this order: under the search bar on phones and tablets, and in a slider under the main banner on desktop. Changes show right away."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add banner
          </Button>
        }
      />
      {reorder.isError && <Alert tone="error">{getErrorMessage(reorder.error)}</Alert>}
      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No banners yet"
            description="Add your first banner. It appears on the home page while it is live."
          />
        }
      >
        {() => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Banner']}
            rowKey={(b) => b.id}
            minWidth={760}
            dimmed={query.isPlaceholderData || reorder.isPending}
          />
        )}
      </QueryState>

      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={editor.item ? 'Edit banner' : 'Add banner'}
        size="lg"
      >
        {/* Keyed so the form starts fresh for each banner. */}
        <BannerForm key={editor.item?.id ?? 'new'} banner={editor.item} onDone={editor.close} />
      </Modal>
      <DeleteBannerDialog banner={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function DeleteBannerDialog({ banner, onClose }: { banner: Banner | null; onClose: () => void }) {
  const remove = useDeleteBanner();
  return (
    <Modal open={banner !== null} onClose={onClose} title="Delete this banner?">
      <div className="space-y-4">
        {banner && (
          <img
            src={mediaUrl(banner.imageUrl)}
            alt=""
            className="aspect-[2/1] w-full rounded-lg object-cover ring-1 ring-slate-200"
          />
        )}
        <p className="text-sm text-slate-600">
          The banner and its picture will be removed for good. To take it down for now, switch off “Live”
          instead.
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
              banner &&
              remove.mutate(banner.id, {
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
