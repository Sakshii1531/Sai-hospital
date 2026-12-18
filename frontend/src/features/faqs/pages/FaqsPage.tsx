import { ArrowDown, ArrowUp, ImagePlus, MessageCircleQuestion, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

import { ActiveToggle, DataTable, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, Modal, PageHeader, buttonStyles } from '@/components/ui';
import { HERO_IMAGE_MAX_MB, HERO_IMAGE_TYPES, useSetSiteImage, useSiteSettings } from '@/features/settings';
import { useEditor } from '@/hooks/use-editor';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import type { Faq } from '@/types/api';

import { useDeleteFaq, useFaqs, useReorderFaqs, useUpdateFaq } from '../api';
import { FaqForm } from '../components/FaqForm';

/** The API returns at most 100 per page; FAQs are a short list, so one page holds them all. */
const ALL = { page: 1, limit: 100 } as const;

export function FaqsPage() {
  const query = useFaqs(ALL);
  const update = useUpdateFaq();
  const reorder = useReorderFaqs();
  const editor = useEditor<Faq>();
  const [deleting, setDeleting] = useState<Faq | null>(null);
  const items = query.data?.items ?? [];

  const move = (index: number, by: -1 | 1) => {
    const ids = items.map((f) => f.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate(ids);
  };

  const columns: Column<Faq>[] = [
    {
      header: 'Order',
      className: 'w-24',
      cell: (f) => {
        const index = items.indexOf(f);
        return (
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move “${f.question}” up`}
              disabled={index === 0 || reorder.isPending}
              onClick={() => move(index, -1)}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move “${f.question}” down`}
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
      header: 'Question',
      cell: (f) => (
        <div className="max-w-xl">
          <p className="font-medium text-slate-900">{f.question}</p>
          <p className="mt-0.5 line-clamp-2 text-slate-500">{f.answer}</p>
        </div>
      ),
    },
    {
      header: 'On website',
      cell: (f) => (
        <ActiveToggle
          active={f.isActive}
          name={f.question}
          onChange={(isActive) => update.mutate({ id: f.id, data: { isActive } })}
        />
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (f) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => editor.openEdit(f)}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDeleting(f)}>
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
        title="FAQs"
        description="Questions and answers shown in the FAQ section of the website’s home page, in this order."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add question
          </Button>
        }
      />
      {reorder.isError && <Alert tone="error">{getErrorMessage(reorder.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No questions yet"
            description="Add your first question. The FAQ section appears on the website once there is one."
          />
        }
      >
        {() => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Question']}
            rowKey={(f) => f.id}
            minWidth={720}
            dimmed={query.isPlaceholderData || reorder.isPending}
          />
        )}
      </QueryState>
      <FaqImageCard />

      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={editor.item ? 'Edit question' : 'Add question'}
      >
        <FaqForm faq={editor.item} onDone={editor.close} />
      </Modal>
      <DeleteFaqDialog faq={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function DeleteFaqDialog({ faq, onClose }: { faq: Faq | null; onClose: () => void }) {
  const remove = useDeleteFaq();
  return (
    <Modal open={faq !== null} onClose={onClose} title="Delete this question?">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          “{faq?.question}” will be removed from the website for good. To take it down for now, switch off “On
          website” instead.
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
              faq &&
              remove.mutate(faq.id, {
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

/** The picture beside the questions on the website; uploaded as soon as it is chosen. */
function FaqImageCard() {
  const inputId = useId();
  const url = mediaUrl(useSiteSettings().data?.faqImageUrl);
  const setImage = useSetSiteImage('faq-image');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  const save = (file: File | null) => {
    if (file && !HERO_IMAGE_TYPES.includes(file.type)) {
      return setMessage({ tone: 'error', text: 'Choose a JPG, PNG or WebP image.' });
    }
    if (file && file.size > HERO_IMAGE_MAX_MB * 1024 * 1024) {
      return setMessage({ tone: 'error', text: `Choose an image of ${HERO_IMAGE_MAX_MB} MB or smaller.` });
    }
    setMessage(null);
    setImage.mutate(file, {
      onSuccess: () => setMessage({ tone: 'success', text: file ? 'Picture updated.' : 'Picture removed.' }),
      onError: (error) => setMessage({ tone: 'error', text: getErrorMessage(error) }),
    });
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Section picture</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Shown beside the questions on large screens. Without one, a simple illustration is used.
        </p>
      </div>
      <div className="grid gap-6 p-4 md:grid-cols-[minmax(0,16rem)_1fr]">
        <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-slate-50 ring-1 ring-slate-200">
          {url ? (
            <img src={url} alt="Current FAQ picture" className="size-full object-contain p-3" />
          ) : (
            <span className="flex flex-col items-center text-sm text-slate-400">
              <MessageCircleQuestion className="mb-2 size-10" aria-hidden="true" />
              No picture yet
            </span>
          )}
        </div>
        <div className="space-y-4">
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>A cut-out (PNG or WebP with a transparent background) blends best with the white card.</li>
            <li>Roughly square, at least 800 px wide. JPG, PNG or WebP, up to {HERO_IMAGE_MAX_MB} MB.</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <label
              htmlFor={inputId}
              className={cn(
                buttonStyles({ variant: 'secondary' }),
                'cursor-pointer',
                setImage.isPending && 'pointer-events-none opacity-60',
              )}
            >
              <ImagePlus className="size-4" aria-hidden="true" />
              {setImage.isPending ? 'Saving…' : url ? 'Replace picture' : 'Upload picture'}
            </label>
            <input
              id={inputId}
              type="file"
              accept={HERO_IMAGE_TYPES.join(',')}
              className="sr-only"
              disabled={setImage.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ''; // allow picking the same file again
                if (file) save(file);
              }}
            />
            {url && (
              <Button variant="ghost" disabled={setImage.isPending} onClick={() => save(null)}>
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
          {message && <Alert tone={message.tone}>{message.text}</Alert>}
        </div>
      </div>
    </section>
  );
}
