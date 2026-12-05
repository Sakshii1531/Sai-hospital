import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router';

/**
 * App-style back arrow: returns to the previous screen, or to `fallback` when the page was
 * opened directly (no in-app history to go back to).
 */
export function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate();
  const canGoBack = typeof window !== 'undefined' && (window.history.state as { idx?: number } | null)?.idx;
  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() => (canGoBack ? navigate(-1) : navigate(fallback))}
      className="-ml-2 inline-flex size-10 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 active:bg-slate-200"
    >
      <ChevronLeft className="size-6" aria-hidden="true" />
    </button>
  );
}
