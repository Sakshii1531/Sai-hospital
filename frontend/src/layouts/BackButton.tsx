import { ArrowLeft, ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router';

import { cn } from '@/lib/cn';

/**
 * Back arrow: returns to the previous screen, or to `fallback` when the page was opened
 * directly (no in-app history to go back to).
 * - default: an icon-only, app-style chevron for compact headers;
 * - `label`: an arrow with text, for desktop pages;
 * - `light`: white, for use on a coloured background.
 */
export function BackButton({
  fallback,
  label,
  light = false,
  className,
}: {
  fallback: string;
  label?: string;
  light?: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const goBack = () => {
    const canGoBack = (window.history.state as { idx?: number } | null)?.idx;
    if (canGoBack) navigate(-1);
    else navigate(fallback);
  };

  if (label) {
    return (
      <button
        type="button"
        onClick={goBack}
        className={cn(
          'group inline-flex h-9 items-center gap-2 rounded-full pr-3.5 pl-2 text-sm font-medium transition-colors',
          light
            ? 'text-white hover:bg-white/15'
            : 'text-slate-600 hover:bg-white hover:text-brand-700 hover:shadow-sm',
          className,
        )}
      >
        <span
          className={cn(
            'flex size-6 items-center justify-center rounded-full transition-transform group-hover:-translate-x-0.5',
            light ? 'bg-white/20' : 'bg-brand-50 text-brand-700',
          )}
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
        </span>
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label="Back"
      onClick={goBack}
      className={cn(
        '-ml-2 inline-flex size-10 shrink-0 items-center justify-center rounded-full',
        light
          ? 'text-white hover:bg-white/15 active:bg-white/25'
          : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200',
        className,
      )}
    >
      <ChevronLeft className="size-6" aria-hidden="true" />
    </button>
  );
}
