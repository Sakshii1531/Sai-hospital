import { useState } from 'react';

import { Button, Modal } from '@/components/ui';

import { PrivacyPolicy, TermsOfUse } from '../documents';
import { LEGAL_PROSE, LEGAL_UPDATED } from '../legal';

const DOCS = {
  terms: { title: 'Terms of use', Body: TermsOfUse },
  privacy: { title: 'Privacy policy', Body: PrivacyPolicy },
};

/**
 * "Terms of use" and "Privacy policy" as inline buttons that open the document in a pop-up,
 * so reading them doesn't leave (and reset) the form they sit in.
 */
export function LegalLink({ doc, className }: { doc: keyof typeof DOCS; className?: string }) {
  const [open, setOpen] = useState(false);
  const { title, Body } = DOCS[doc];
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ?? 'font-semibold text-brand-700 underline underline-offset-2 hover:text-brand-800'
        }
      >
        {title}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} size="lg">
        <p className="mb-4 text-xs text-slate-500">Last updated {LEGAL_UPDATED}</p>
        <div className={LEGAL_PROSE}>
          <Body />
        </div>
        <div className="mt-6 flex justify-end">
          <Button onClick={() => setOpen(false)}>Close</Button>
        </div>
      </Modal>
    </>
  );
}
