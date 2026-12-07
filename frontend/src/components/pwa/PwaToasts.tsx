import { RefreshCw, WifiOff } from 'lucide-react';
import { useState } from 'react';

import { applyUpdate, usePwa } from '@/lib/pwa';

/**
 * App-wide status pills, on every layout: "You're offline" while the connection is down, and
 * "New version available" once an update has downloaded. Placed above the phone tab bar.
 */
export function PwaToasts() {
  const { online, updateReady } = usePwa();
  const [updating, setUpdating] = useState(false);
  if (online && !updateReady) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      {!online && (
        <p className="pointer-events-auto flex items-center gap-2 rounded-full bg-slate-900/90 px-4 py-2.5 text-sm font-medium text-white shadow-lg backdrop-blur motion-safe:animate-[toast-in_220ms_ease-out]">
          <WifiOff className="size-4 text-amber-300" aria-hidden="true" />
          You're offline · showing saved info
        </p>
      )}
      {updateReady && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-slate-900/90 py-1.5 pr-1.5 pl-4 text-sm text-white shadow-lg backdrop-blur motion-safe:animate-[toast-in_220ms_ease-out]">
          <span>A new version is available</span>
          <button
            type="button"
            disabled={updating}
            onClick={() => {
              setUpdating(true);
              applyUpdate();
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 font-semibold text-slate-900 active:scale-95 disabled:opacity-70"
          >
            <RefreshCw className={updating ? 'size-3.5 animate-spin' : 'size-3.5'} aria-hidden="true" />
            Update
          </button>
        </div>
      )}
    </div>
  );
}
