import { useState } from 'react';

import { useMembershipCheck, useMyMemberships } from '@/features/memberships';

export const MEMBER_NO = /^MEM-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/**
 * "Do you have a membership?" Yes: its number is checked before any benefit is used. No: straight
 * on to the payment. A member's own number is filled in and checked by itself.
 *
 * `choice` is what the booking sends: a checked number, "none", or undefined while undecided.
 */
export function useMembershipChoice(forFamily: boolean) {
  const mine = useMyMemberships();
  const active = mine.data?.find((m) => m.status === 'active' && m.memberNo);
  const [answer, setAnswer] = useState<'yes' | 'no'>();
  const [typed, setTyped] = useState<string>();
  const [submitted, setSubmitted] = useState<string>();

  // Benefits are the member's own: booking for family starts without an answer.
  const has = answer ?? (active && !forFamily ? 'yes' : undefined);
  const number = typed ?? active?.memberNo ?? '';
  const checking = submitted ?? active?.memberNo ?? '';
  const check = useMembershipCheck(
    { memberNo: checking, ...(forFamily && { forFamily }) },
    has === 'yes' && MEMBER_NO.test(checking),
  );
  /** The result is about the number in the box, not one that was changed since. */
  const applied = number === checking;
  const valid = has === 'yes' && applied && check.data?.valid === true;

  return {
    has,
    number,
    checking,
    applied,
    check,
    membership: valid ? mine.data?.find((m) => m.memberNo === checking) : undefined,
    choice: has === 'no' ? 'none' : valid ? checking : undefined,
    answer: setAnswer,
    type: (value: string) => setTyped(value.toUpperCase().replace(/\s/g, '')),
    apply: () => setSubmitted(number),
  };
}
export type MembershipChoice = ReturnType<typeof useMembershipChoice>;
