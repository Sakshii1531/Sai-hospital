/**
 * A doctor visit and lab tests as one booking: one bill, one check-in at the reception, and each
 * part with its own status. Home sample collection is booked on its own (see home-collection) and never joins this flow.
 */
export { addDoctorPath, addTestsPath, bookingPath } from './paths';
export { useCreateBooking, useMyBookings } from './api';
export { BookingCard } from './components/BookingCard';
