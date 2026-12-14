import { BellOff, BellRing, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';

import { usePushSwitch } from '../push';

const FAILED = 'This could not be changed. Check your connection and try again.';

/** The switch on the Notifications page. Not shown where the browser can't do it. */
export function PushCard() {
  const { available, support, on, blocked, toggle } = usePushSwitch();
  if (!available) return null;
  const Icon = on ? BellRing : BellOff;

  return (
    <section
      aria-label="Notifications on this device"
      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full',
            on ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500',
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="font-medium text-slate-900">
            {on ? 'Notifications are on for this device' : 'Get notifications on this device'}
          </p>
          <p className="text-sm text-slate-600">
            {support === 'home_screen'
              ? 'On iPhone and iPad, first add this site to your Home Screen: tap Share, then “Add to Home Screen”. Open it from there and turn notifications on.'
              : blocked
                ? 'They are blocked in your browser. Allow notifications for this site in the browser’s settings, then reload this page.'
                : on
                  ? 'You are told about updates even when the site is closed.'
                  : 'Be told about updates even when the site is closed.'}
          </p>
          {toggle.isError && (
            <p role="alert" className="mt-1 text-sm text-red-700">
              {FAILED}
            </p>
          )}
        </div>
      </div>
      {support === 'ok' && !blocked && (
        <Button
          variant={on ? 'secondary' : 'primary'}
          isLoading={toggle.isPending}
          onClick={() => toggle.mutate()}
          className="shrink-0"
        >
          {on ? 'Turn off' : 'Turn on'}
        </Button>
      )}
    </section>
  );
}

const DISMISS_KEY = 'sai-push-prompt-dismissed';

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) !== null;
  } catch {
    return false;
  }
}

/** A one-line offer where a notification would help. "Not now" hides it for good. */
export function PushPrompt({ text }: { text: string }) {
  const { available, support, on, blocked, toggle } = usePushSwitch();
  const [dismissed, setDismissed] = useState(wasDismissed);
  if (!available || support !== 'ok' || on || blocked || dismissed) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Storage blocked: hidden for this visit only.
    }
    setDismissed(true);
  };

  return (
    <div className="flex items-center gap-3 rounded-xl border border-brand-100 bg-brand-50 py-2.5 pr-2 pl-4">
      <BellRing className="size-5 shrink-0 text-brand-700" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm text-slate-700" role={toggle.isError ? 'alert' : undefined}>
        {toggle.isError ? FAILED : text}
      </p>
      <Button size="sm" isLoading={toggle.isPending} onClick={() => toggle.mutate()} className="shrink-0">
        Turn on
      </Button>
      <button
        type="button"
        aria-label="Not now"
        onClick={dismiss}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-brand-100"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
