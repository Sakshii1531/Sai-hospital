import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, CalendarX, KeyRound, MessageSquareText, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { QueryState } from '@/components/feedback';
import { Alert, Button, Modal, TextField } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { applyServerErrors } from '@/lib/form';
import type { Schemas } from '@/types/api';

import { useDeleteAccount, useDeletionCheck, useSendDeletionCode } from '../api';

const schema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code we texted you'),
  confirm: z.literal(true, { error: 'Tick this box to confirm' }),
});
type Values = z.input<typeof schema>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Delete account" for patients: what it does, what blocks it, and a delete confirmed by a texted code. */
export function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border border-red-200 bg-white">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700">
            <Trash2 className="size-[18px]" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">Delete account</h2>
            <p className="text-sm text-slate-500">
              Erase your personal details and close your account. This can&apos;t be undone.
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          className="shrink-0 border-red-200 text-red-700 hover:bg-red-50"
          onClick={() => setOpen(true)}
        >
          Delete my account
        </Button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete your account?">
        {open && <DeleteAccountDialog onCancel={() => setOpen(false)} />}
      </Modal>
    </section>
  );
}

function DeleteAccountDialog({ onCancel }: { onCancel: () => void }) {
  const check = useDeletionCheck(true);
  const remove = useDeleteAccount();
  const sendCode = useSendDeletionCode();
  const [sent, setSent] = useState<Schemas['OtpSent'] | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { code: '' } });

  const textCode = () => {
    setFormError(null);
    sendCode.mutate(undefined, {
      onSuccess: setSent,
      onError: (error) => setFormError(getErrorMessage(error)),
    });
  };

  const onSubmit = handleSubmit(({ code }) => {
    setFormError(null);
    remove.mutate(
      { code },
      {
        onError: (error) => setFormError(applyServerErrors(error, setError)),
      },
    );
  });

  return (
    <QueryState query={check}>
      {(c) =>
        !c.canDelete ? (
          <div className="space-y-4">
            <Alert tone="error" title="Your account can't be deleted yet">
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {c.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </Alert>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={onCancel}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            {formError && <Alert tone="error">{formError}</Alert>}
            <ul className="space-y-2.5 text-sm text-slate-700">
              <li className="flex gap-2.5">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
                Your name, contact and health details and photo are erased, and you are signed out on every
                device. You can sign up again later with the same mobile number, as a new account.
              </li>
              {(c.willCancel.appointments > 0 || c.willCancel.labOrders > 0) && (
                <li className="flex gap-2.5">
                  <CalendarX className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
                  {[
                    c.willCancel.appointments > 0 &&
                      plural(c.willCancel.appointments, 'unpaid visit', 'unpaid visits'),
                    c.willCancel.labOrders > 0 &&
                      plural(c.willCancel.labOrders, 'unpaid lab order', 'unpaid lab orders'),
                  ]
                    .filter(Boolean)
                    .join(' and ')}{' '}
                  will be cancelled.
                </li>
              )}
              {c.familyMembers > 0 && (
                <li className="flex gap-2.5">
                  <Users className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
                  {plural(c.familyMembers, 'family member', 'family members')} will be removed.
                </li>
              )}
              {c.hasActiveMembership && (
                <li className="flex gap-2.5">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden="true" />
                  Your active membership ends, and its remaining benefits are lost (no refund).
                </li>
              )}
            </ul>
            <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
              Past visit, report and payment records are kept as the law requires, but no longer linked to
              your name or contact details.
            </p>
            {sent ? (
              <div className="space-y-2">
                <p className="flex items-start gap-2 text-sm text-slate-600">
                  <MessageSquareText className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden="true" />
                  We texted a code to {sent.mobile}.{' '}
                  <button
                    type="button"
                    className="font-semibold text-brand-700 hover:underline disabled:opacity-60"
                    disabled={sendCode.isPending}
                    onClick={textCode}
                  >
                    Send again
                  </button>
                </p>
                {sent.devCode && (
                  <Alert tone="info" title="Test mode: no SMS is sent">
                    The code is{' '}
                    <span className="font-mono font-semibold tracking-widest">{sent.devCode}</span>.{' '}
                    <button
                      type="button"
                      className="font-semibold underline"
                      onClick={() => setValue('code', sent.devCode!, { shouldValidate: true })}
                    >
                      Use it
                    </button>
                  </Alert>
                )}
                <TextField
                  label="6-digit code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  icon={<KeyRound />}
                  error={errors.code?.message}
                  {...register('code')}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-600">
                  To confirm it&apos;s you, we&apos;ll text a code to your mobile.
                </p>
                <Button type="button" variant="secondary" isLoading={sendCode.isPending} onClick={textCode}>
                  <MessageSquareText className="size-4" aria-hidden="true" />
                  Text me a code
                </Button>
              </div>
            )}
            <label className="flex items-start gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                className="mt-0.5 size-4 rounded border-slate-300 accent-red-600"
                aria-invalid={Boolean(errors.confirm) || undefined}
                {...register('confirm')}
              />
              I understand my account will be deleted permanently.
            </label>
            {errors.confirm && <p className="-mt-2 text-xs text-red-700">{errors.confirm.message}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={onCancel}>
                Keep my account
              </Button>
              <Button type="submit" variant="danger" disabled={!sent} isLoading={remove.isPending}>
                <Trash2 className="size-4" aria-hidden="true" />
                Delete account
              </Button>
            </div>
          </form>
        )
      }
    </QueryState>
  );
}
