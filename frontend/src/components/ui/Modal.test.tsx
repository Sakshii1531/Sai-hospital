import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Modal } from './Modal';

// jsdom has no showModal/close; these behave like a browser's, including the `close` event that
// arrives a moment after close().
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    setTimeout(() => this.dispatchEvent(new Event('close')), 0);
  };
});
afterEach(() => {
  // @ts-expect-error put jsdom back as it was
  delete HTMLDialogElement.prototype.showModal;
  // @ts-expect-error put jsdom back as it was
  delete HTMLDialogElement.prototype.close;
});

function TwoSteps() {
  const [step, setStep] = useState<'choose' | 'form' | null>('choose');
  return (
    <>
      <Modal open={step === 'choose'} onClose={() => setStep(null)} title="Choose">
        <button type="button" onClick={() => setStep('form')}>
          Next
        </button>
      </Modal>
      <Modal open={step === 'form'} onClose={() => setStep(null)} title="Form">
        <p>The form</p>
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('moving from one dialog to the next keeps the next one open', async () => {
    render(<TwoSteps />);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(screen.getByText('The form')).toBeInTheDocument();
  });

  it('closing the dialog itself (Esc) still tells the page', async () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Hi">
        body
      </Modal>,
    );
    const dialog = document.querySelector('dialog')!;
    act(() => dialog.close());
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
