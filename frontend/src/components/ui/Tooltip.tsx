import { cloneElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '@/lib/cn';

const MAX_WIDTH = 256;
const GAP = 8;

interface Position {
  x: number;
  y: number;
  below: boolean;
}

/**
 * Explains an element on hover, keyboard focus or tap. Drawn in a portal with fixed
 * positioning, so table and card edges never clip it; it flips below near the top of the
 * screen. The text is also linked with aria-describedby for screen readers.
 *
 * Disabled buttons fire no mouse events: give them `aria-disabled` instead of `disabled`
 * when they need a tooltip saying why.
 */
export function Tooltip({
  content,
  children,
}: {
  content: ReactNode;
  children: ReactElement<{ 'aria-describedby'?: string }>;
}) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<Position | null>(null);

  const show = () => {
    const rect = anchor.current?.getBoundingClientRect();
    if (!rect) return;
    const below = rect.top < 72;
    const half = Math.min(MAX_WIDTH, window.innerWidth - 2 * GAP) / 2;
    setPosition({
      x: Math.min(Math.max(rect.left + rect.width / 2, half + GAP), window.innerWidth - half - GAP),
      y: below ? rect.bottom + GAP : rect.top - GAP,
      below,
    });
  };
  const hide = () => setPosition(null);

  // A fixed tooltip would drift away from its element while the page scrolls.
  useEffect(() => {
    if (!position) return;
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [position]);

  return (
    <span
      ref={anchor}
      className="inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => e.key === 'Escape' && hide()}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <span id={id} className="sr-only">
        {content}
      </span>
      {position &&
        createPortal(
          <span
            aria-hidden="true"
            style={{ left: position.x, top: position.y, maxWidth: MAX_WIDTH }}
            className={cn(
              'pointer-events-none fixed z-[100] w-max -translate-x-1/2 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs leading-snug font-normal text-white shadow-lg',
              !position.below && '-translate-y-full',
            )}
          >
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
