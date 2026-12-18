import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

/**
 * The panel's menu on phones and tablets: slides in from the left. A native <dialog>, so focus
 * trapping, Esc and the backdrop come for free; tapping the backdrop closes it too.
 */
export function MenuDrawer({
  open,
  onClose,
  header,
  children,
}: {
  open: boolean;
  onClose: () => void;
  header: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    else if (!open && dialog.open) dialog.close?.();
  }, [open]);

  // The page behind stays put while the menu is open.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  // Widened to the desktop layout (a rotated tablet): the sidebar takes over.
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const onChange = () => desktop.matches && onClose();
    desktop.addEventListener('change', onChange);
    return () => desktop.removeEventListener('change', onChange);
  }, [open, onClose]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-label="Menu"
      className="m-0 h-dvh max-h-none w-80 max-w-[85vw] bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/40 open:animate-[drawer-in_200ms_ease-out]"
    >
      {open && (
        <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 pr-2 pl-4">
            {header}
            {/* First in focus order, so opening the menu doesn't bring up the keyboard for the search. */}
            <button
              type="button"
              aria-label="Close menu"
              onClick={onClose}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}
