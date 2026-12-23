import type { Workspace } from '../../hooks/use-workspace';
import type { Booking } from '../../types/models';
import { dollars } from '../../services/client';
import styles from './BookingsView.module.css';

export function BookingDetails({
  workspace,
  selectedBooking,
}: {
  workspace: Workspace;
  selectedBooking: Booking;
}) {
  const { bookingDetailsOrigin, setTab, setBookingForm, name, edit } = workspace;
  return (
    <section className="card">
      <button
        className={styles.backButton}
        onClick={() => {
          if (bookingDetailsOrigin === 'calendar') setTab('calendar');
          else setBookingForm(null);
        }}
      >
        ← Back to {bookingDetailsOrigin === 'calendar' ? 'calendar' : 'bookings'}
      </button>
      <div className={styles.detailHeading}>
        <div>
          <span className={styles.detailEyebrow}>Booking details</span>
          <h2>{selectedBooking.guest}</h2>
          <p>{name(selectedBooking.propertyId)}</p>
        </div>
        {!selectedBooking.canceled && (
          <button className="primary" onClick={() => edit(selectedBooking)}>
            Edit booking
          </button>
        )}
      </div>
      <dl className={styles.detailGrid}>
        <div>
          <dt>Check-in</dt>
          <dd>{selectedBooking.checkIn}</dd>
        </div>
        <div>
          <dt>Check-out</dt>
          <dd>{selectedBooking.checkOut}</dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>{dollars(selectedBooking.priceCents)}</dd>
        </div>
        <div>
          <dt>Payment status</dt>
          <dd>
            {selectedBooking.paymentStatus === 'partial'
              ? 'Partially paid'
              : selectedBooking.paymentStatus === 'paid'
                ? 'Paid'
                : 'Unpaid'}
          </dd>
        </div>
        {Boolean(selectedBooking.canceled) && (
          <div>
            <dt>Booking status</dt>
            <dd>Canceled</dd>
          </div>
        )}
        <div>
          <dt>Contact</dt>
          <dd>{selectedBooking.contact || 'Not provided'}</dd>
        </div>
        <div>
          <dt>Notes</dt>
          <dd>{selectedBooking.notes || 'No notes'}</dd>
        </div>
      </dl>
    </section>
  );
}
