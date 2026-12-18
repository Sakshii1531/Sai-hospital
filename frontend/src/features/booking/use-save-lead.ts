import { useEffect, useRef, type RefObject } from 'react';

import { saveLead, type SaveLeadInput } from '@/features/leads';

import { leadFrom, type BookingDraft } from './draft';

/** After the last keystroke: a save per pause, not per letter. */
const PAUSE_MS = 800;

/**
 * Saves the unfinished booking as it goes, once there is a name and a phone number. In the
 * background: a save that fails must never get in the way of booking (the next one sends it all).
 */
export function useSaveLead(draft: BookingDraft, branchId: string, done: RefObject<boolean>) {
  const lead = leadFrom(draft, branchId);
  const body = lead && JSON.stringify(lead);
  const sent = useRef('');
  const sentStep = useRef(draft.step);
  useEffect(() => {
    if (!body || body === sent.current) return;
    const timer = setTimeout(
      () => {
        // Booked meanwhile: the booking tells the hospital now.
        if (done.current) return;
        sent.current = body;
        sentStep.current = draft.step;
        saveLead(JSON.parse(body) as SaveLeadInput).catch(() => {
          sent.current = '';
        });
        // A step further: at once, so a quick visitor is never ahead of what is saved.
      },
      draft.step === sentStep.current ? PAUSE_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [body, done, draft.step]);
}
