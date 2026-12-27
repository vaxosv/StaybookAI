import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { Workspace } from '../../hooks/use-workspace';
import type { Booking } from '../../types/models';
import { request, dollars } from '../../services/client';
import { Modal } from '../../../../shared/components/Modal/Modal';
import styles from './BookingsView.module.css';

function displayDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function BookingList({ workspace }: { workspace: Workspace }) {
  const { records, name, search, setSearch, addBooking, setBookingForm, showBooking, edit, run } =
    workspace;
  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);
  const filteredBookings = records.bookings.filter((booking) =>
    (booking.guest + ' ' + name(booking.propertyId)).toLowerCase().includes(search.toLowerCase()),
  );
  const paidTotal = (bookingId: string) =>
    records.payments
      .filter((payment) => payment.bookingId === bookingId)
      .reduce((sum, payment) => sum + payment.amountCents, 0);
  return (
    <section className={styles.page}>
      <div className={styles.pageHeading}>
        <div>
          <h2>Bookings</h2>
        </div>
        <div className={`actions ${styles.recordActions}`}>
          <button className="primary new-stay" onClick={addBooking}>
            <Plus size={16} />
            Add booking
          </button>
          <button onClick={() => setBookingForm('payment')}>Record payment</button>
        </div>
      </div>
      <div className={styles.listHeader}>
        <div className={styles.searchWrap}>
          <Search size={18} aria-hidden="true" />
          <input
            className={styles.bookingSearch}
            type="search"
            aria-label="Search guest or apartment"
            placeholder="Search guest or apartment"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <div className={styles.bookingList}>
        {filteredBookings.length > 0 && (
          <div className={styles.columnHeadings} aria-hidden="true">
            <span>Guest</span>
            <span>Check-in</span>
            <span>Check-out</span>
            <span>Price</span>
            <span>Paid</span>
            <span>Actions</span>
          </div>
        )}
        {filteredBookings.map((b) => (
          <article className={styles.bookingCard} key={b.id}>
            <div className={styles.bookingTop}>
              <div className={styles.guestInfo}>
                <div>
                  <h3>{b.guest}</h3>
                  <p>
                    <span>{name(b.propertyId)}</span>
                    <span>
                      {b.canceled
                        ? 'Canceled'
                        : b.paymentStatus === 'partial'
                          ? 'Partially paid'
                          : b.paymentStatus === 'paid'
                            ? 'Paid'
                            : 'Unpaid'}
                    </span>
                  </p>
                </div>
              </div>
            </div>
            <div className={styles.stayDetails}>
              <div>
                <span>Check-in</span>
                <strong>{displayDate(b.checkIn)}</strong>
              </div>
              <div>
                <span>Check-out</span>
                <strong>{displayDate(b.checkOut)}</strong>
              </div>
              <div>
                <span>Price</span>
                <strong>{dollars(b.priceCents)}</strong>
              </div>
              <div>
                <span>Paid</span>
                <strong>{dollars(paidTotal(b.id))}</strong>
              </div>
            </div>
            <div className={styles.bookingActions}>
              <button
                className={styles.viewButton}
                onClick={() => showBooking(b, 'bookings')}
              >
                View details
              </button>
              {!b.canceled && (
                <>
                  <button className={styles.secondaryAction} onClick={() => edit(b)}>
                    Edit
                  </button>
                  <button className={styles.cancelAction} onClick={() => setBookingToCancel(b)}>
                    Cancel
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
        {!records.bookings.length && (
          <div className={styles.emptyState}>
            <strong>No bookings yet</strong>
            <p>Your guest stays will appear here.</p>
            <button className="primary" onClick={addBooking}>
              <Plus size={16} /> Add your first booking
            </button>
          </div>
        )}
        {records.bookings.length > 0 && filteredBookings.length === 0 && (
          <div className={styles.emptyState}>
            <strong>No bookings found</strong>
            <p>Try another guest or apartment name.</p>
          </div>
        )}
      </div>
      {bookingToCancel && (
        <Modal
          title="Cancel this booking?"
          onDismiss={() => setBookingToCancel(null)}
          actions={
            <>
              <button type="button" onClick={() => setBookingToCancel(null)}>Keep booking</button>
              <button
                type="button"
                className="primary"
                data-danger
                onClick={() => {
                  const id = bookingToCancel.id;
                  setBookingToCancel(null);
                  void run(() => request('/cancel', { id }));
                }}
              >
                Cancel booking
              </button>
            </>
          }
        >
          <p>
            <strong>{bookingToCancel.guest}</strong> will no longer have a reservation at{' '}
            {name(bookingToCancel.propertyId)} from {displayDate(bookingToCancel.checkIn)} to{' '}
            {displayDate(bookingToCancel.checkOut)}.
          </p>
        </Modal>
      )}
    </section>
  );
}
