import { BadgeCheck, IdCard } from 'lucide-react';

import { Alert, Button, Spinner, TextField } from '@/components/ui';
import { BookingStep } from '@/features/appointments';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';

import { MEMBER_NO, type MembershipChoice } from '../membership-choice';

export function MembershipCheck({ state: m, error }: { state: MembershipChoice; error?: string }) {
  const { applied } = m;
  const badFormat = applied && m.checking !== '' && !MEMBER_NO.test(m.checking);
  const result = applied ? m.check.data : undefined;
  const refused = result && !result.valid ? result.message : undefined;
  const failed = applied && m.check.isError ? getErrorMessage(m.check.error) : undefined;

  return (
    <BookingStep icon={IdCard} title="Membership">
      <fieldset>
        <legend className="mb-2 text-sm text-slate-700">Do you have a hospital membership?</legend>
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          {(['yes', 'no'] as const).map((value) => (
            <label
              key={value}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium',
                m.has === value ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200',
              )}
            >
              <input
                type="radio"
                name="has-membership"
                className="accent-brand-600"
                checked={m.has === value}
                onChange={() => m.answer(value)}
              />
              {value === 'yes' ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      </fieldset>

      {m.has === 'yes' && (
        <form
          noValidate
          className="space-y-3 sm:max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            m.apply();
          }}
        >
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label="Membership number"
                placeholder="MEM-XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={20}
                value={m.number}
                onChange={(e) => m.type(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" disabled={!m.number} isLoading={m.check.isFetching}>
              Check
            </Button>
          </div>
          {badFormat && (
            <p role="alert" className="text-sm text-red-600">
              Enter the number as on your card, like MEM-AB12-CD34
            </p>
          )}
          {result?.valid && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900"
            >
              <BadgeCheck className="mt-px size-4 shrink-0" aria-hidden="true" />
              <span>
                <span className="font-semibold">{result.plan}</span> membership applied
                {result.validUntil && `, valid until ${formatDate(result.validUntil)}`}.
              </span>
            </p>
          )}
          {applied && m.check.isFetching && !result && <Spinner className="size-5 text-brand-600" />}
          {(refused ?? failed) && <Alert tone="error">{refused ?? failed}</Alert>}
          {!result?.valid && (
            <Button variant="secondary" size="sm" onClick={() => m.answer('no')}>
              Continue without membership
            </Button>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </BookingStep>
  );
}
