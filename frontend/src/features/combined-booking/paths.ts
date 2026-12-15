/** "Add lab tests?" right after a doctor booking. */
export const addTestsPath = (appointmentId: string) => `/book-appointment/${appointmentId}/tests`;

/** A doctor visit and lab tests booked together. */
export const bookingPath = (id: string) => `/my-bookings/${id}`;

/** "Book a doctor too?" right after a lab order. */
export const addDoctorPath = (labOrderId: string) => `/order-tests/${labOrderId}/doctor`;
