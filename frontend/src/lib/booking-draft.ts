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
