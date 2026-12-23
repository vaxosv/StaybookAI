import type { Workspace } from '../../hooks/use-workspace';
import { BookingDetails } from './BookingDetails';
import { BookingForm } from './BookingForm';
import { BookingList } from './BookingList';
import { PaymentForm } from './PaymentForm';

export function BookingsView({ workspace }: { workspace: Workspace }) {
  const { bookingForm, records, selectedBookingId } = workspace;
  const selectedBooking = records.bookings.find((booking) => booking.id === selectedBookingId);
  if (bookingForm === 'details' && selectedBooking)
    return <BookingDetails workspace={workspace} selectedBooking={selectedBooking} />;
  if (bookingForm === 'booking') return <BookingForm workspace={workspace} />;
  if (bookingForm === 'payment') return <PaymentForm workspace={workspace} />;
  return <BookingList workspace={workspace} />;
}
