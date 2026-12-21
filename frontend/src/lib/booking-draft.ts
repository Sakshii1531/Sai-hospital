/** Where the booking form keeps what was typed, for this browser tab only. */
export const BOOKING_DRAFT_KEY = 'booking-draft';

/** On sign-out: the next person on this device must not find someone's details in the form. */
export function clearBookingDraft() {
  try {
    sessionStorage.removeItem(BOOKING_DRAFT_KEY);
  } catch {
    // Storage switched off: nothing was saved either.
  }
}

/** The patient details given with a booking (as the API keeps them). */
export interface BookedIntake {
  name: string;
  fatherName: string;
  age: number;
  dateOfBirth?: string;
  phone: string;
  address: string;
  illness: string;
}

/** A booking to make again because its time to pay ran out: the form starts from its details. */
export interface BookAgain {
  /** The booking let go; the form takes it in once. */
  id: string;
  intake?: BookedIntake;
}

/** Router state for a link to the booking form that books this one again. */
export const bookAgainState = (booking: { id: string; intake?: BookedIntake }) => ({
  again: { id: booking.id, ...(booking.intake && { intake: booking.intake }) } satisfies BookAgain,
});

/** What a "Book again" link brought to the booking form, if anything. */
export const bookAgainFromState = (state: unknown) => (state as { again?: BookAgain } | null)?.again;
