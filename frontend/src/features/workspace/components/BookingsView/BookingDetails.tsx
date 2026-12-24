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
  const { bookingDetailsOrigin, setTab, setBookingForm, name, edit, records } = workspace;
  const payments = records.payments.filter((payment) => payment.bookingId === selectedBooking.id);
  const totalPaid = payments.reduce((sum, payment) => sum + payment.amountCents, 0);
  const displayDate = (value: string) => {
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };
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
      <section className={styles.paymentsSection} aria-labelledby="booking-payments-title">
        <div className={styles.paymentsHeading}>
          <h3 id="booking-payments-title">Payments</h3>
          <span>
            {payments.length === 0
              ? 'None recorded'
              : `${dollars(totalPaid)} received · ${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}`}
          </span>
        </div>
        {payments.length === 0 ? (
          <p className={styles.noPayments}>No payments recorded for this guest yet.</p>
        ) : (
          <ul className={styles.paymentList}>
            {payments.map((payment) => (
              <li key={payment.id}>
                <span>{displayDate(payment.date)}</span>
                <strong>{dollars(payment.amountCents)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
