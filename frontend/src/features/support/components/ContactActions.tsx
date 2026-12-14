import { Clock, MessageSquareText, Phone, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { BottomSheet } from '@/components/ui';
import { useContacts } from '@/features/settings';
import { cn } from '@/lib/cn';

import { useVisitorUnread } from '../api';
import { setRowsChatOpen, useReplyAlert } from '../reply-alerts';
import { CallSupport } from './CallSupport';
import { SupportChat } from './SupportChat';

type Panel = 'chat' | 'call' | null;

const TITLES = { chat: 'Chat with us', call: 'Call support' } as const;

/**
 * The chat / call card, centred on the screen over a dimmed page. A native <dialog>: focus stays
 * inside, Esc closes it; a click on the dimmed backdrop closes it too.
 */
function CenteredCard({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    else if (!open && dialog.open) dialog.close?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby={titleId}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] overflow-hidden rounded-2xl bg-white p-0 text-left text-slate-900 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-[2px] open:motion-safe:animate-[card-in_180ms_ease-out]"
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-center justify-between gap-3 bg-brand-600 px-5 py-3.5 text-white">
            <h2 id={titleId} className="font-semibold">
              {title}
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="rounded-md p-1 text-brand-100 hover:bg-white/10 hover:text-white"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="overflow-y-auto overscroll-contain p-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}

/** A red count on a button's corner. */
function UnreadDot({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        'absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-white',
        className,
      )}
    >
      {count > 9 ? '9+' : count}
    </span>
  );
}

const unreadLabel = (count: number) =>
  count > 0 ? `, ${count} unread repl${count === 1 ? 'y' : 'ies'}` : '';

/**
 * Desktop website: the strip above the header with "Contact Us" and "Click to Call". `start` is
 * shown at its left (the branch selector).
 */
export function ContactBar({ start }: { start?: ReactNode }) {
  const { supportHours } = useContacts();
  const [panel, setPanel] = useState<Panel>(null);
  const [lastPanel, setLastPanel] = useState<Exclude<Panel, null>>('chat');

  const openPanel = (key: Exclude<Panel, null>) => {
    setLastPanel(key);
    setPanel(key);
  };
  const unread = useReplyAlert(panel === 'chat', () => openPanel('chat'));

  const action = (key: Exclude<Panel, null>, label: string, Icon: typeof Phone, count = 0) => (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`${label}${unreadLabel(count)}`}
      onClick={() => openPanel(key)}
      className="inline-flex h-7 items-center gap-1.5 text-xs font-semibold text-brand-700 transition-colors hover:text-brand-800"
    >
      <span className="relative">
        <Icon className="size-3.5" aria-hidden="true" />
        <UnreadDot count={count} className="-top-2 -right-2.5" />
      </span>
      {label}
    </button>
  );

  return (
    <div className="border-b border-slate-200 bg-slate-50">
      <div className="mx-auto flex h-10 w-full max-w-7xl items-center justify-between gap-6 px-8">
        <div className="flex min-w-0 items-center gap-4">
          {start}
          {supportHours && (
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Support: {supportHours}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-6">
          {action('chat', 'Contact Us', MessageSquareText, unread)}
          {action('call', 'Click to Call', Phone)}
        </div>
      </div>
      <CenteredCard open={panel !== null} title={TITLES[lastPanel]} onClose={() => setPanel(null)}>
        <div className="theme-site">
          {lastPanel === 'chat' ? <SupportChat open={panel === 'chat'} /> : <CallSupport />}
        </div>
      </CenteredCard>
    </div>
  );
}

/** Phones and tablets (app header): chat and call icons that open bottom sheets. */
export function ContactIconButtons() {
  const [panel, setPanel] = useState<Panel>(null);
  const unread = useReplyAlert(panel === 'chat', () => setPanel('chat'));
  const icon = (key: Exclude<Panel, null>, label: string, Icon: typeof Phone, count = 0) => (
    <button
      type="button"
      aria-label={`${label}${unreadLabel(count)}`}
      aria-haspopup="dialog"
      onClick={() => setPanel(key)}
      className="relative inline-flex size-10 items-center justify-center rounded-full text-brand-700 active:bg-brand-50"
    >
      <Icon className="size-5" aria-hidden="true" />
      <UnreadDot count={count} className="top-1 right-0.5" />
    </button>
  );
  return (
    <>
      {icon('chat', 'Contact us (chat)', MessageSquareText, unread)}
      {icon('call', 'Click to call', Phone)}
      <BottomSheet open={panel !== null} onClose={() => setPanel(null)} title={panel ? TITLES[panel] : ''}>
        <div className="theme-site">
          {panel === 'chat' && <SupportChat open />}
          {panel === 'call' && <CallSupport />}
        </div>
      </BottomSheet>
    </>
  );
}

/**
 * Mobile app's Profile page: "Chat with us" and "Call support" as list rows (`<li>`s, for a
 * grouped list), opening the same chat and call sheets. Shows the unread-reply count; alerts
 * come from useSupportReplyAlerts (mounted by the app shell), so this doesn't alert again.
 */
export function ContactSupportRows() {
  const { supportHours } = useContacts();
  const [panel, setPanel] = useState<Panel>(null);
  const conversation = useVisitorUnread();
  // Tell the background alerts whether the chat is open here.
  useEffect(() => {
    setRowsChatOpen(panel === 'chat');
    return () => setRowsChatOpen(false);
  }, [panel]);
  const unread = panel === 'chat' ? 0 : (conversation?.unreadForVisitor ?? 0);

  const row = (
    key: Exclude<Panel, null>,
    label: string,
    hint: string,
    Icon: typeof Phone,
    tone: string,
    count = 0,
  ) => (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={`${label}${unreadLabel(count)}`}
      onClick={() => setPanel(key)}
      className="flex min-h-14 w-full items-center gap-3.5 px-3.5 py-2.5 text-left active:bg-slate-50"
    >
      <span className={cn('relative flex size-9 shrink-0 items-center justify-center rounded-xl', tone)}>
        <Icon className="size-[18px]" aria-hidden="true" />
        <UnreadDot count={count} className="-top-1.5 -right-1.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-slate-900">{label}</span>
        <span className="block truncate text-xs text-slate-500">{hint}</span>
      </span>
      {count > 0 && (
        <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">New</span>
      )}
    </button>
  );

  return (
    <>
      <li>
        {row(
          'chat',
          'Chat with us',
          supportHours ? `Support team · ${supportHours}` : 'Message our support team',
          MessageSquareText,
          'bg-brand-50 text-brand-700',
          unread,
        )}
      </li>
      <li>
        {row('call', 'Call support', 'Talk to the hospital desk', Phone, 'bg-emerald-50 text-emerald-700')}
        <BottomSheet open={panel !== null} onClose={() => setPanel(null)} title={panel ? TITLES[panel] : ''}>
          <div className="theme-site">
            {panel === 'chat' && <SupportChat open />}
            {panel === 'call' && <CallSupport />}
          </div>
        </BottomSheet>
      </li>
    </>
  );
}
