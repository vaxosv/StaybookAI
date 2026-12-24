import { useEffect, useRef, useState } from 'react';
import { BookOpen, CircleAlert, Plus, Search } from 'lucide-react';
import type { Workspace } from '../../hooks/use-workspace';
import type { Booking } from '../../types/models';
import { request, dollars } from '../../services/client';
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
  const cancelDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (bookingToCancel && cancelDialog.current && !cancelDialog.current.open)
      cancelDialog.current.showModal();
  }, [bookingToCancel]);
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
                    {name(b.propertyId)} ·{' '}
                    {b.canceled
                      ? 'Canceled'
                      : b.paymentStatus === 'partial'
                        ? 'Partially paid'
                        : b.paymentStatus === 'paid'
                          ? 'Paid'
                          : 'Unpaid'}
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
                className={`primary ${styles.viewButton}`}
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
            <span className={styles.guestIcon}>
              <BookOpen size={21} />
            </span>
            <strong>No bookings yet</strong>
            <p>Your guest stays will appear here.</p>
            <button onClick={addBooking}>
              <Plus size={16} /> Add your first booking
            </button>
          </div>
        )}
        {records.bookings.length > 0 && filteredBookings.length === 0 && (
          <div className={styles.emptyState}>
            <span className={styles.guestIcon}>
              <Search size={21} />
            </span>
            <strong>No bookings found</strong>
            <p>Try another guest or apartment name.</p>
          </div>
        )}
      </div>
      <dialog
        ref={cancelDialog}
        className={styles.confirmDialog}
        aria-labelledby="cancel-booking-title"
        aria-describedby="cancel-booking-description"
        onClose={() => setBookingToCancel(null)}
      >
        {bookingToCancel && (
          <>
            <span className={styles.confirmIcon}>
              <CircleAlert size={22} />
            </span>
            <h2 id="cancel-booking-title">Cancel this booking?</h2>
            <p id="cancel-booking-description">
              Cancel the stay for <strong>{bookingToCancel.guest}</strong> at{' '}
              {name(bookingToCancel.propertyId)} from {bookingToCancel.checkIn} to{' '}
              {bookingToCancel.checkOut}?
            </p>
            <div className={styles.confirmActions}>
              <button type="button" autoFocus onClick={() => cancelDialog.current?.close()}>
                Keep booking
              </button>
              <button
                type="button"
                className={`primary ${styles.confirmCancel}`}
                onClick={() => {
                  const id = bookingToCancel.id;
                  cancelDialog.current?.close();
                  void run(() => request('/cancel', { id }));
                }}
              >
                Cancel booking
              </button>
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
