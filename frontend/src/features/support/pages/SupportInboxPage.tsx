import {
  ArrowLeft,
  BellRing,
  CircleCheck,
  Globe,
  Inbox,
  Mail,
  MessageSquareText,
  Phone,
  RotateCcw,
  SendHorizontal,
  UserRound,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { FilterSelect, SearchInput } from '@/components/data';
import { Alert, Badge, Button, PageHeader, Spinner } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import type { SupportConversation, SupportMessage } from '@/types/api';

import { useAlertPermission } from '../alerts';
import { useConversation, useConversations, useReply, useSetConversationStatus, useThread } from '../api';
import { INQUIRY_TOPICS, topicLabel, type InquiryTopic } from '../schemas';

const FILTERS = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
] as const;

/** "10:42 AM" today, otherwise "4 Dec". */
function when(iso: string) {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return formatDate(iso, today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });
}

/** Offers system notifications for new messages until the browser has an answer. */
function AlertsToggle() {
  const { permission, request } = useAlertPermission();
  if (permission === 'granted' || permission === 'unsupported') return null;
  if (permission === 'denied') {
    return (
      <p className="text-xs text-slate-500">
        Desktop alerts are blocked in this browser&apos;s site settings.
      </p>
    );
  }
  return (
    <Button variant="secondary" size="sm" onClick={() => void request()}>
      <BellRing className="size-4" aria-hidden="true" />
      Turn on desktop alerts
    </Button>
  );
}

function ConversationRow({
  c,
  active,
  onOpen,
}: {
  c: SupportConversation;
  active: boolean;
  onOpen: () => void;
}) {
  const waiting = c.unreadForSupport > 0;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active || undefined}
        className={cn(
          'flex w-full gap-3 border-l-2 px-4 py-3 text-left transition-colors',
          active ? 'border-brand-600 bg-brand-50/60' : 'border-transparent hover:bg-slate-50',
        )}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          {c.isPatient ? (
            <UserRound className="size-4" aria-hidden="true" />
          ) : (
            <Globe className="size-4" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={cn(
                'truncate text-sm',
                waiting ? 'font-semibold text-slate-900' : 'font-medium text-slate-800',
              )}
            >
              {c.name}
            </span>
            <span className="shrink-0 text-[11px] text-slate-400">{when(c.lastMessageAt)}</span>
          </span>
          {c.topic && (
            <span className="mb-0.5 inline-block rounded bg-slate-100 px-1.5 py-px text-[10px] font-medium text-slate-600">
              {topicLabel(c.topic)}
            </span>
          )}
          <span className="flex items-center justify-between gap-2">
            <span className={cn('truncate text-xs', waiting ? 'text-slate-700' : 'text-slate-500')}>
              {c.lastSender === 'support' && 'You: '}
              {c.lastMessage}
            </span>
            {waiting && (
              <span className="shrink-0 text-[11px] font-semibold text-brand-700">
                {c.unreadForSupport} new
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

function Message({ m }: { m: SupportMessage }) {
  const staff = m.sender === 'support';
  return (
    <li className={cn('flex flex-col gap-1', staff ? 'items-end' : 'items-start')}>
      <p
        className={cn(
          'max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap',
          staff ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-slate-100 text-slate-800',
        )}
      >
        {m.body}
      </p>
      <span className="px-1 text-[10px] text-slate-400">
        {staff && `${m.authorName ?? 'Support'} · `}
        {formatDate(m.createdAt, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
      </span>
    </li>
  );
}

function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const conversation = useConversation(id);
  const thread = useThread(id);
  const reply = useReply(id);
  const setStatus = useSetConversationStatus();
  const [text, setText] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const count = thread.data?.length ?? 0;

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [count]);

  const send = () => {
    const body = text.trim();
    if (!body || reply.isPending) return;
    reply.mutate(body, { onSuccess: () => setText('') });
  };

  const c = conversation.data;
  if (!c) return <Spinner className="m-auto size-6 text-brand-600" />;
  const closed = c.status === 'closed';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-start gap-3 border-b border-slate-200 px-4 py-3">
        <button
          type="button"
          aria-label="Back to conversations"
          onClick={onBack}
          className="-ml-1 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 font-semibold text-slate-900">
            {c.name}
            {c.isPatient ? (
              <Badge tone="info" icon={UserRound}>
                Patient account
              </Badge>
            ) : (
              <Badge tone="neutral" icon={Globe}>
                Website guest
              </Badge>
            )}
            {c.source === 'contact_form' && (
              <Badge tone="info" icon={MessageSquareText}>
                Contact form{c.topic && ` · ${topicLabel(c.topic)}`}
              </Badge>
            )}
            {closed && (
              <Badge tone="success" icon={CircleCheck}>
                Closed
              </Badge>
            )}
          </p>
          <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-slate-500">
            {c.phone && (
              <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 hover:text-brand-700">
                <Phone className="size-3.5" aria-hidden="true" />
                {c.phone}
              </a>
            )}
            {c.email && (
              <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 hover:text-brand-700">
                <Mail className="size-3.5" aria-hidden="true" />
                {c.email}
              </a>
            )}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          isLoading={setStatus.isPending}
          onClick={() => setStatus.mutate({ id, status: closed ? 'open' : 'closed' })}
        >
          {closed ? (
            <RotateCcw className="size-4" aria-hidden="true" />
          ) : (
            <CircleCheck className="size-4" aria-hidden="true" />
          )}
          {closed ? 'Reopen' : 'Mark resolved'}
        </Button>
      </header>

      <ul ref={list} aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {(thread.data ?? []).map((m) => (
          <Message key={m.id} m={m} />
        ))}
      </ul>

      <form
        className="border-t border-slate-200 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {reply.isError && (
          <div className="mb-2">
            <Alert tone="error">{getErrorMessage(reply.error)}</Alert>
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            aria-label="Reply"
            rows={2}
            maxLength={2000}
            placeholder={
              closed
                ? 'Reply to reopen this conversation…'
                : 'Write a reply… (Enter to send, Shift+Enter for a new line)'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            className="max-h-40 min-h-11 flex-1 resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
          />
          <Button type="submit" disabled={!text.trim()} isLoading={reply.isPending}>
            <SendHorizontal className="size-4" aria-hidden="true" />
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Admin: conversations from the website's "Contact Us" chat, and replying to them. */
export function SupportInboxPage() {
  const { get, set } = useListParams();
  const filter = (get('status') || 'open') as (typeof FILTERS)[number]['value'];
  const selected = orUndefined(get('c'));
  const topic = orUndefined(get('topic')) as InquiryTopic | undefined;
  const query = useConversations({
    page: 1,
    limit: 50,
    status: filter === 'all' ? undefined : filter,
    topic,
    search: orUndefined(get('search')),
  });
  const items = query.data?.items ?? [];
  const waiting = items.filter((c) => c.unreadForSupport > 0).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Support chat"
        description={
          waiting
            ? `${waiting} conversation${waiting === 1 ? '' : 's'} waiting for a reply.`
            : 'Messages from the website’s “Contact Us” chat. New messages appear automatically.'
        }
        actions={<AlertsToggle />}
      />
      <div className="grid h-[calc(100dvh-14rem)] min-h-[28rem] grid-cols-1 overflow-hidden rounded-lg border border-slate-200 bg-white lg:grid-cols-[22rem_1fr]">
        <aside
          className={cn('flex min-h-0 flex-col border-slate-200 lg:border-r', selected && 'hidden lg:flex')}
        >
          <div className="space-y-2 border-b border-slate-200 p-3">
            <div
              role="tablist"
              aria-label="Status"
              className="grid grid-cols-3 rounded-md bg-slate-100 p-0.5"
            >
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.value}
                  onClick={() => set({ status: f.value === 'open' ? undefined : f.value, c: undefined })}
                  className={cn(
                    'h-8 rounded text-[13px] font-medium',
                    filter === f.value
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2 max-sm:flex-col">
              <div className="min-w-0 flex-1">
                <SearchInput
                  value={get('search')}
                  onChange={(search) => set({ search })}
                  placeholder="Name, phone or email"
                />
              </div>
              <FilterSelect
                label="All topics"
                value={get('topic')}
                onChange={(t) => set({ topic: t || undefined, c: undefined })}
                options={INQUIRY_TOPICS}
              />
            </div>
          </div>
          {query.isPending ? (
            <Spinner className="m-auto size-6 text-brand-600" />
          ) : items.length === 0 ? (
            <div className="m-auto flex flex-col items-center gap-2 p-6 text-center text-sm text-slate-500">
              <Inbox className="size-8 text-slate-300" aria-hidden="true" />
              No conversations here.
            </div>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
              {items.map((c) => (
                <ConversationRow
                  key={c.id}
                  c={c}
                  active={c.id === selected}
                  onOpen={() => set({ c: c.id })}
                />
              ))}
            </ul>
          )}
        </aside>
        <section className={cn('min-h-0', !selected && 'hidden lg:flex')}>
          {selected ? (
            <Thread key={selected} id={selected} onBack={() => set({ c: undefined })} />
          ) : (
            <div className="m-auto flex flex-col items-center gap-2 p-6 text-center text-sm text-slate-500">
              <MessageSquareText className="size-10 text-slate-300" aria-hidden="true" />
              Choose a conversation to read and reply.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
