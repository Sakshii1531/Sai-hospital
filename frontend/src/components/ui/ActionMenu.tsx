import { EllipsisVertical, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '@/lib/cn';

import { buttonStyles } from './button-styles';

export interface ActionMenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** Why it can't be used now: shown under the label, which stays readable but does nothing. */
  blockedReason?: string;
  danger?: boolean;
}

const WIDTH = 240;
const GAP = 4;

/**
 * "⋯" button with the less used actions of a table row. Like Tooltip, the menu is drawn in a
 * portal with fixed positioning, so the table's edges never clip it; it opens upwards when there
 * is no room below. Arrow keys move between items; Esc closes it.
 */
export function ActionMenu({
  label,
  items,
  disabled,
}: {
  label: string;
  items: ActionMenuItem[];
  disabled?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const open = rect !== null;
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true });
    const close = () => setRect(null);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) close();
    };
    // Stays with its button while the page or the table scrolls; gone once that is off screen.
    const follow = () => {
      const next = trigger.current?.getBoundingClientRect();
      setRect(next && next.bottom > 0 && next.top < window.innerHeight ? next : null);
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const closeToTrigger = () => {
    setRect(null);
    trigger.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      return closeToTrigger();
    }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + step + all.length) % all.length]?.focus();
  };

  // Rough height, only to choose a side: blocked items have a second line or two.
  const height = items.reduce((sum, item) => sum + (item.blockedReason ? 84 : 36), 12);
  const upwards = rect !== null && rect.bottom + GAP + height > window.innerHeight && rect.top > height;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={rect !== null}
        disabled={disabled}
        onClick={(e) => setRect(rect ? null : e.currentTarget.getBoundingClientRect())}
        className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }), 'w-8 px-0', rect && 'bg-slate-100')}
      >
        <EllipsisVertical className="size-4" aria-hidden="true" />
      </button>
      {rect &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            style={{
              width: WIDTH,
              left: Math.max(8, rect.right - WIDTH),
              ...(upwards ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
            }}
            className="fixed z-50 rounded-lg border border-slate-200 bg-white p-1.5 text-left shadow-lg shadow-slate-900/10"
          >
            {items.map(({ label: text, icon: Icon, onSelect, blockedReason, danger }) => (
              <button
                key={text}
                type="button"
                role="menuitem"
                aria-disabled={blockedReason ? true : undefined}
                onClick={() => {
                  if (blockedReason) return;
                  closeToTrigger();
                  onSelect();
                }}
                className={cn(
                  'flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium focus:outline-none',
                  blockedReason
                    ? 'cursor-not-allowed text-slate-400 focus-visible:bg-slate-50'
                    : danger
                      ? 'text-red-700 hover:bg-red-50 focus-visible:bg-red-50'
                      : 'text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100',
                )}
              >
                <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  {text}
                  {blockedReason && (
                    <span className="mt-0.5 block text-xs leading-snug font-normal text-slate-500">
                      {blockedReason}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
