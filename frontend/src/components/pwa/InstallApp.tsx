import { ChevronRight, Download, Share, SquarePlus, X } from 'lucide-react';
import { useState } from 'react';

import { BottomSheet } from '@/components/ui';
import { useSiteName } from '@/features/settings';
import { promptInstall, usePwa } from '@/lib/pwa';

const DISMISS_KEY = 'sai:install-dismissed';
const DISMISS_DAYS = 14;

function wasDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Boolean(at) && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/** Whether "Install app" can be offered here: Android/desktop prompt, or iPhone instructions. */
function useInstallOffer() {
  const { canPrompt, iosManual, installed } = usePwa();
  return { available: !installed && (canPrompt || iosManual), canPrompt, iosManual };
}

/** Runs the install: the browser's dialog, or the iPhone steps sheet. */
function useInstallAction() {
  const { canPrompt } = usePwa();
  const [iosOpen, setIosOpen] = useState(false);
  const install = () => {
    if (canPrompt) void promptInstall();
    else setIosOpen(true);
  };
  const sheet = <IosInstallSheet open={iosOpen} onClose={() => setIosOpen(false)} />;
  return { install, sheet };
}

/** Home-screen card on phones: "Get the app". Hidden once installed, or for two weeks after "Not now". */
export function InstallAppCard() {
  const siteName = useSiteName();
  const { available } = useInstallOffer();
  const { install, sheet } = useInstallAction();
  const [dismissed, setDismissed] = useState(wasDismissed);
  if (!available || dismissed) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Storage blocked: hide for this visit only.
    }
    setDismissed(true);
  };

  return (
    <div className="relative flex items-center gap-3.5 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-white shadow-lg shadow-brand-800/20">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 -right-8 size-32 rounded-full bg-white/10"
      />
      <img
        src="/icons/apple-touch-icon.png"
        alt=""
        className="relative size-12 shrink-0 rounded-xl shadow-md ring-1 ring-white/20"
      />
      <div className="relative min-w-0 flex-1">
        <p className="font-semibold">Get the {siteName} app</p>
        <p className="text-xs text-brand-100">Faster, full screen, works offline.</p>
      </div>
      <button
        type="button"
        onClick={install}
        className="relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-brand-700 transition-transform active:scale-95"
      >
        <Download className="size-4" aria-hidden="true" />
        Install
      </button>
      <button
        type="button"
        aria-label="Not now"
        onClick={dismiss}
        className="absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-full text-brand-100 active:bg-white/15"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
      {sheet}
    </div>
  );
}

/** A row for menus ("More" sheet). Renders nothing when installing isn't possible. */
export function InstallAppRow() {
  const siteName = useSiteName();
  const { available } = useInstallOffer();
  const { install, sheet } = useInstallAction();
  if (!available) return null;
  return (
    <>
      <button
        type="button"
        onClick={install}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-3 text-left transition-transform active:scale-[0.98]"
      >
        <img src="/icons/apple-touch-icon.png" alt="" className="size-10 shrink-0 rounded-xl" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">Install the app</span>
          <span className="block text-xs text-slate-500">Add {siteName} to your home screen</span>
        </span>
        <ChevronRight className="size-5 text-brand-700" aria-hidden="true" />
      </button>
      {sheet}
    </>
  );
}

/** iPhone / iPad: Safari has no install prompt, so show the three taps instead. */
function IosInstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const siteName = useSiteName();
  const steps = [
    {
      icon: Share,
      text: (
        <>
          Tap <strong>Share</strong> in Safari's toolbar
        </>
      ),
    },
    {
      icon: SquarePlus,
      text: (
        <>
          Choose <strong>Add to Home Screen</strong>
        </>
      ),
    },
    {
      icon: Download,
      text: (
        <>
          Tap <strong>Add</strong>: {siteName} opens full screen, like any app
        </>
      ),
    },
  ];
  return (
    <BottomSheet open={open} onClose={onClose} title="Install on iPhone">
      <div className="theme-site">
        <ol className="space-y-3">
          {steps.map(({ icon: Icon, text }, i) => (
            <li
              key={i}
              className="flex items-center gap-3.5 rounded-2xl bg-slate-50 p-3.5 text-sm text-slate-700"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700 shadow-sm ring-1 ring-slate-200">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span>
                <span className="mr-1 font-semibold text-brand-700">{i + 1}.</span>
                {text}
              </span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 h-12 w-full rounded-xl bg-brand-600 text-sm font-semibold text-white active:bg-brand-700"
        >
          Got it
        </button>
      </div>
    </BottomSheet>
  );
}
